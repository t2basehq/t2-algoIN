import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import * as crypto from 'crypto';
import * as OTPAuth from 'otpauth';
import { config } from '../config/config.js';
import { SupabaseService } from './supabase.service.js';
import { encrypt, decrypt } from '../common/utils/encryption.util.js';

@Injectable()
export class DhanAuthService {
    private readonly logger = new Logger(DhanAuthService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Retrieves the latest unexpired Dhan access token from the database.
     * If the token is expired or within 5 minutes of expiring, it automatically generates a new one.
     */
    async getValidToken(): Promise<string> {
        const client = this.supabaseService.getAdminClient();
        if (!client) throw new Error("Supabase admin client not initialized.");

        // Check for latest non-expired token (giving a 5 minute buffer)
        const cutoffTime = new Date();
        cutoffTime.setMinutes(cutoffTime.getMinutes() + 5);

        const { data: latestToken, error } = await client
            .from('dhan_auth')
            .select('access_token, expiry_time')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) {
            this.logger.error(`Error querying existing dhan tokens: ${error.message}`);
        }

        if (latestToken) {
            const expiryTime = new Date(latestToken.expiry_time);
            if (expiryTime > cutoffTime) {
                try {
                    // Decrypt safely if valid
                    return await decrypt(latestToken.access_token);
                } catch (err: any) {
                    this.logger.error(`Failed to decrypt token from DB: ${err.message}. Generating completely new token.`);
                    // Fallthrough to generation.
                }
            }
        }

        // If we made it here, no valid token exists. Generate a new one.
        this.logger.log('No valid Dhan token found matching buffer. Generating new token via TOTP...');
        const nextToken = await this.generateAndPersistToken();
        return nextToken;
    }

    /**
     * Generates a structural access token targeting Dhan's production Auth API via TOTP
     * and securely persists it into the 'dhan_auth' table.
     */
    private async generateAndPersistToken(): Promise<string> {
        const clientId = config.dhan.auth.clientId;
        const pin = config.dhan.auth.pin;
        const secret = config.dhan.auth.totpSecret;

        if (!clientId || !pin || !secret) {
            this.logger.error('Missing DHAN_CLIENT_ID, DHAN_PIN, or DHAN_TOTP_SECRET environment variables. Cannot generate token.');
            throw new HttpException('System auth variables are missing.', HttpStatus.INTERNAL_SERVER_ERROR);
        }

        try {
            // 1. Generate TOTP using native crypto
            // Prevent clock-skew issues: If we are at the exact edge of a 30s window, wait 2 seconds.
            // Dhan's server may be slightly behind and reject our new TOTP.
            let currentSec = new Date().getSeconds();
            if (currentSec % 30 < 3) {
                this.logger.debug(`[DEBUG] Boundary detected (${currentSec}s). Waiting 3s to let Dhan sync...`);
                await new Promise(res => setTimeout(res, 3000));
            }

            this.logger.debug(`[DEBUG] clientId: ${clientId} | pin: ${pin} | secret length: ${secret.length}`);
            // Do not print full secret to logs, just first/last chars
            this.logger.debug(`[DEBUG] secret preview: ${secret.substring(0, 3)}...${secret.substring(secret.length - 3)}`);
            
            const totp = this.generateTOTP(secret);
            this.logger.debug(`[DEBUG] Generated TOTP code: ${totp}`);

            const authUrl = `https://auth.dhan.co/app/generateAccessToken?dhanClientId=${clientId}&pin=${pin}&totp=${totp}`;
            this.logger.debug(`[DEBUG] Sending POST to: ${authUrl}`);
            const authResponse = await fetch(authUrl, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                }
            });

            const responseText = await authResponse.text();
            let responseData: any;
            try {
                responseData = JSON.parse(responseText);
            } catch (e) {
                responseData = null;
            }

            const isInitialError = !authResponse.ok || (responseData && responseData.status === 'error') || !responseData || (!responseData.data?.accessToken && !responseData.accessToken);

            if (isInitialError) {
                this.logger.warn(`Dhan token generation failed: [${authResponse.status}] ${responseText}. Retrying in 5 seconds due to potential clock skew...`);
                
                // Clock skew retry
                await new Promise(res => setTimeout(res, 5000));
                const retryTotp = this.generateTOTP(secret);
                const retryUrl = `https://auth.dhan.co/app/generateAccessToken?dhanClientId=${clientId}&pin=${pin}&totp=${retryTotp}`;
                
                const retryResponse = await fetch(retryUrl, {
                    method: 'POST',
                    headers: { 'Accept': 'application/json' }
                });
                
                const retryText = await retryResponse.text();
                try {
                    responseData = JSON.parse(retryText);
                } catch(e) {
                    responseData = null;
                }
                
                const isRetryError = !retryResponse.ok || (responseData && responseData.status === 'error') || !responseData || (!responseData.data?.accessToken && !responseData.accessToken);
                
                if (isRetryError) {
                     this.logger.error(`Dhan token retry failed: [${retryResponse.status}] ${retryText}`);
                     throw new HttpException('Failed to generate Dhan access token from broker after retry.', HttpStatus.BAD_GATEWAY);
                }
            }

            const accessToken = responseData.data?.accessToken || responseData.accessToken;
            
            if (!accessToken) {
                 this.logger.error(`Failed to locate accessToken in Dhan payload: ${JSON.stringify(responseData)}`);
                 throw new HttpException('Invalid broker payload, missing token', HttpStatus.INTERNAL_SERVER_ERROR);
            }
            
            // Assume 24 hours expiry if broker doesn't specify explicitly
            let expiryTime = new Date();
             
            if (responseData.expiryTime || responseData.data?.expiryTime) {
                // If it provides an explicit time
                 expiryTime = new Date(responseData.expiryTime || responseData.data?.expiryTime);
            } else {
                 expiryTime.setHours(expiryTime.getHours() + 24);
            }

            // Protect the bare token before persisting it to Supabase
            const encryptedToken = await encrypt(accessToken);

            // 3. Persist string to Supabase via admin client to bypass RLS
            const client = this.supabaseService.getAdminClient();
            if (!client) throw new Error("Supabase admin client not initialized.");
            
            const { error: insertError } = await client
                .from('dhan_auth')
                .insert({
                    access_token: encryptedToken,
                    expiry_time: expiryTime.toISOString(),
                });

            if (insertError) {
                this.logger.error(`Failed to persist new Dhan token to database: ${insertError.message}`);
                // Return it anyway so sync can use it in memory, even if persistence dropped.
            } else {
                this.logger.log('Successfully generated and persisted new Dhan access token.');
            }

            return accessToken;

        } catch (error: any) {
            if (error instanceof HttpException) throw error;
            this.logger.error(`Unexpected error during token generation: ${error.message}`);
            throw new HttpException('Internal error generating system token.', HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Native TOTP generation based on RFC 6238
     * Uses OTPAuth library to match Dhan's strict format requirements.
     */
    private generateTOTP(secret: string): string {
        const totp = new OTPAuth.TOTP({
            issuer: "Dhan",
            label: "DhanHQ",
            algorithm: "SHA1",
            digits: 6,
            period: 30,
            secret: OTPAuth.Secret.fromBase32(secret)
        });

        return totp.generate();
    }
}
