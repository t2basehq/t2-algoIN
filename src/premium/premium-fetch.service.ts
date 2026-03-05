import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js'; // Verify path
import { config } from '../config/config.js';
import { decrypt } from '../common/utils/encryption.util.js';
import { TradingLogger } from '../common/logger/trading.logger.js';

@Injectable()
export class PremiumFetchService {
    private readonly logger = new Logger(PremiumFetchService.name);

    constructor(
        private readonly supabaseService: SupabaseService
    ) { }

    async fetchPremiumForZoneGroup(zoneGroupId: string) {
        TradingLogger.logStepStart('PREMIUM_FETCH_STARTED', { zone_group_id: zoneGroupId });
        this.logger.log(`Fetching premium candles for zone group: ${zoneGroupId}`);

        // We use serviceRoleClient if available, otherwise getClient() to bypass RLS issues for backend operations
        const getDbClient = () => (this.supabaseService as any).serviceRoleClient || this.supabaseService.getClient();

        // Step 1: Fetch Zone by zone_group_id
        // There are 2 zones per group, we just need one for the time/timeframe as they share it
        const { data: zones, error: zoneError } = await getDbClient()
            .from('zones')
            .select('zone_group_id, start_time, end_time, timeframe')
            .eq('zone_group_id', zoneGroupId)
            .limit(1);

        if (zoneError || !zones || zones.length === 0) {
            this.logger.error(`Zone group not found: ${zoneGroupId}`);
            throw new HttpException('Zone group not found', HttpStatus.NOT_FOUND);
        }

        const zone = zones[0];

        if (!zone.end_time) {
            this.logger.error(`Zone end_time is null for zone group: ${zoneGroupId}`);
            throw new HttpException('Zone end_time cannot be null', HttpStatus.BAD_REQUEST);
        }

        this.logger.debug(`Found zone configuration for timeframe: ${zone.timeframe}`);

        // Step 2: Fetch Strike Selections directly using the passed zoneGroupId
        const { data: strikes, error: strikesError } = await getDbClient()
            .from('strike_selections')
            .select(`
        option_contract_id,
        option_type,
        atm_price,
        option_contracts (
            security_id,
            instrument
        )
      `)
            .eq('zone_group_id', zoneGroupId);

        if (strikesError || !strikes || strikes.length === 0) {
            this.logger.error(`No strike selections found for zone group: ${zoneGroupId}`);
            throw new HttpException('No strike selections found', HttpStatus.BAD_REQUEST);
        }

        this.logger.log(`Found ${strikes.length} strike selections`);

        let ceCandlesSaved = 0;
        let peCandlesSaved = 0;
        const savedDetails = [];
        let hasPartialFailure = false;

        // Audit Log: Premium Fetch Start
        await getDbClient().from('audit_logs').insert([{
            session_id: zone.trading_session_id || null,
            zone_group_id: zoneGroupId,
            event_type: 'PREMIUM_FETCH_START',
            level: 'INFO',
            message: `Starting Premium Fetch for Zone Group: ${zoneGroupId} with ${strikes.length} strikes.`,
            context: { strikesCount: strikes.length }
        }]);

        // Step 2b: Fetch User's Dhan Access Token via Ownership Chain sequentially
        // The relationship joins in PostgREST fail due to missing FKs, so we do it step-by-step
        const { data: zoneData, error: zoneRelError } = await getDbClient()
            .from('zones')
            .select('trading_session_id')
            .eq('zone_group_id', zoneGroupId)
            .limit(1);

        if (zoneRelError || !zoneData || zoneData.length === 0) {
            this.logger.error(`Could not resolve trading session for zone group ${zoneGroupId}`);
            throw new HttpException('Could not resolve token ownership chain (zone)', HttpStatus.INTERNAL_SERVER_ERROR);
        }

        const sessionId = zoneData[0].trading_session_id;
        let userId = null;
        let encryptedToken = null;

        if (sessionId) {
            // Fetch session to get user_id
            const { data: sessionData } = await getDbClient()
                .from('trading_sessions')
                .select('user_id')
                .eq('id', sessionId)
                .limit(1);

            if (sessionData && sessionData.length > 0) {
                userId = sessionData[0].user_id;
            }

            if (userId) {
                // Fetch profile to get token
                const { data: profileData } = await getDbClient()
                    .from('profiles')
                    .select('dhan_access_token')
                    .eq('id', userId)
                    .limit(1);

                if (profileData && profileData.length > 0) {
                    encryptedToken = profileData[0].dhan_access_token;
                }
            }
        }

        if (!encryptedToken) {
            const errorMsg = `No valid Dhan access token found for user ${userId || 'unknown'} in session ${sessionId}`;
            this.logger.error(errorMsg);

            // Log the failure via Audit Logs
            await getDbClient().from('audit_logs').insert([{
                session_id: sessionId || null,
                zone_group_id: zoneGroupId,
                event_type: 'PREMIUM_FETCH_ERROR',
                level: 'ERROR',
                message: errorMsg,
                context: { reason: 'MISSING_USER_TOKEN' }
            }]);

            // Fail the session status as requested
            if (sessionId) {
                await getDbClient()
                    .from('trading_sessions')
                    .update({ status: 'FAILED' })
                    .eq('id', sessionId);
            }

            throw new HttpException(errorMsg, HttpStatus.INTERNAL_SERVER_ERROR);
        }

        let dhanAccessToken = encryptedToken;
        try {
            dhanAccessToken = await decrypt(dhanAccessToken);
        } catch (e) {
            this.logger.error('Failed to decrypt user Dhan token');
            throw new HttpException('Invalid user Dhan token', HttpStatus.INTERNAL_SERVER_ERROR);
        }
        // Ensure base URL fallback
        const dhanBaseUrl = config.dhan.baseUrl;

        // Timeframe conversion (as per prompt, assume 5m -> 5)
        // We can infer interval by stripping 'm'
        const intervalStr = zone.timeframe.replace('m', '');

        // Format dates to YYYY-MM-DD for Dhan API Intraday.
        const formatDate = (d: Date) => {
            const pad = (n: number) => n.toString().padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // only YYYY-MM-DD
        };

        let startD = new Date(zone.start_time);
        let endD = new Date(zone.end_time);

        // Swap if start logic is after end logic due to bad test data
        if (startD.getTime() > endD.getTime()) {
            const temp = startD;
            startD = endD;
            endD = temp;
        }

        const fromDate = formatDate(startD);
        const toDate = formatDate(endD);

        // Step 3 & 4: Process Each Strike and Fetch Candles (Parallelized)
        await Promise.all(strikes.map(async (strike) => {
            const contractId = strike.option_contract_id;
            // Verify nested structure for security data
            const contractDetails = Array.isArray(strike.option_contracts) ? strike.option_contracts[0] : strike.option_contracts;

            if (!contractDetails || !contractDetails.security_id) {
                this.logger.warn(`Missing contract details for strike ${contractId}, skipping.`);
                return;
            }

            const payload = {
                securityId: contractDetails.security_id.toString(),
                exchangeSegment: 'NSE_FNO', // Options are always NSE_FNO
                instrument: contractDetails.instrument || 'OPTIDX',
                interval: intervalStr,
                oi: false,
                fromDate: fromDate,
                toDate: toDate
            };

            try {
                this.logger.debug(`Calling Dhan API for security ${payload.securityId}...`);
                const response = await fetch(`${dhanBaseUrl}/v2/charts/intraday`, {
                    method: 'POST',
                    headers: {
                        'access-token': dhanAccessToken,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    this.logger.error(`Dhan API failed for ${payload.securityId}: ${errorText}`);
                    hasPartialFailure = true;
                    return; // Isolated to this strike execution branch
                }

                const chartData = await response.text();
                // We parse after logging just in case it is invalid JSON
                let jsonData: any = null;
                try {
                    jsonData = JSON.parse(chartData);
                } catch (e) {
                    this.logger.error(`Failed to parse Dhan response: ${chartData}`);
                    hasPartialFailure = true;
                }

                const data = jsonData?.data || jsonData;
                const timestamps = data?.timestamp || data?.start_Time;

                if (!data || !timestamps || timestamps.length === 0) {
                    this.logger.warn(`No candle data returned from Dhan API for ${payload.securityId}.`);
                    hasPartialFailure = true;
                    return;
                }

                const candlesToInsert = [];
                const zoneStartMs = startD.getTime();
                const zoneEndMs = endD.getTime();

                for (let i = 0; i < timestamps.length; i++) {
                    let ts = Number(timestamps[i]);
                    if (!isNaN(ts) && ts < 100000000000) {
                        ts *= 1000;
                    }

                    // Only insert candles matching the zone start time OR zone end time
                    if (ts === zoneStartMs || ts === zoneEndMs) {
                        const candleTime = new Date(ts).toISOString();

                        candlesToInsert.push({
                            option_contract_id: contractId,
                            time: candleTime,
                            open: data.open[i],
                            high: data.high[i],
                            low: data.low[i],
                            close: data.close[i],
                            volume: data.volume[i]
                        });
                    }
                }

                if (candlesToInsert.length !== 2) {
                    const warnMsg = `Expected 2 premium candles for strike ${contractId}, but found ${candlesToInsert.length}.`;
                    this.logger.warn(warnMsg);
                    hasPartialFailure = true;
                    await getDbClient().from('audit_logs').insert([{
                        session_id: zone.trading_session_id || null, // Best effort depending on schema availability
                        zone_group_id: zoneGroupId,
                        option_contract_id: contractId,
                        event_type: 'PREMIUM_FETCH_WARNING',
                        level: 'WARN',
                        message: warnMsg,
                        context: { count: candlesToInsert.length, fromDate, toDate }
                    }]);
                }

                // Step 4: Save Candles Insert
                if (candlesToInsert.length > 0) {
                    const { error: insertError } = await getDbClient()
                        .from('option_candles_5m')
                        .upsert(candlesToInsert, { onConflict: 'option_contract_id,time' });

                    if (insertError) {
                        this.logger.error(`Error saving candles for strike ${contractId}:`, insertError);
                        hasPartialFailure = true;
                    } else {
                        if (strike.option_type === 'CE') {
                            ceCandlesSaved += candlesToInsert.length;
                        } else if (strike.option_type === 'PE') {
                            peCandlesSaved += candlesToInsert.length;
                        }

                        savedDetails.push({
                            option_type: strike.option_type,
                            strike_price: strike.atm_price,
                            candles_saved: candlesToInsert.length
                        });
                    }
                }

            } catch (error) {
                this.logger.error(`Failed to fetch charts for ${payload.securityId}: ${error instanceof Error ? error.message : 'Unknown error'}`);
                hasPartialFailure = true;
            }
        }));

        await getDbClient().from('audit_logs').insert([{
            session_id: zone.trading_session_id || null,
            zone_group_id: zoneGroupId,
            event_type: hasPartialFailure ? 'PREMIUM_FETCH_PARTIAL_FAILURE' : 'PREMIUM_FETCH_SUCCESS',
            level: hasPartialFailure ? 'WARN' : 'INFO',
            message: `Premium Fetch finished for Zone Group: ${zoneGroupId}. partialFailure=${hasPartialFailure}, ceSaved=${ceCandlesSaved}, peSaved=${peCandlesSaved}`,
            context: { ceCandlesSaved, peCandlesSaved, hasPartialFailure }
        }]);

        if (hasPartialFailure) {
            TradingLogger.logStepError('PREMIUM_FETCH_COMPLETED_WITH_ERRORS', new Error('Partial Fetch Failure'), { session_id: zone.trading_session_id, ce_saved: ceCandlesSaved, pe_saved: peCandlesSaved });
        } else {
            TradingLogger.logStepSuccess('PREMIUM_FETCH_COMPLETED', { session_id: zone.trading_session_id, ce_saved: ceCandlesSaved, pe_saved: peCandlesSaved, strikes_processed: savedDetails.length });
        }

        // Validation (return the info back to listener for state progression)
        return {
            zoneGroupId: zoneGroupId,
            ceCandlesSaved: ceCandlesSaved,
            peCandlesSaved: peCandlesSaved,
            savedDetails: savedDetails
        };
    }
}
