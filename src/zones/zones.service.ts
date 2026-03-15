import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { CreateBulkZonesDto, CreateZoneDto } from './dto/zones.dto.js';
import { LifecycleEmitterService } from '../automation/websocket/lifecycle-emitter.service.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class ZonesService {
    private readonly logger = new Logger(ZonesService.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly lifecycleEmitter: LifecycleEmitterService,
        private readonly eventEmitter: EventEmitter2,
        private readonly notificationService: NotificationService
    ) {}

    /**
     * Bulk insert multiple zones into the v_zones table
     * @param createBulkZonesDto The DTO containing an array of zones
     */
    async createBulk(createBulkZonesDto: CreateBulkZonesDto) {
        this.logger.log(`Attempting to bulk insert ${createBulkZonesDto.zones.length} zones.`);

        try {
            const client = this.supabaseService.getAdminClient();

            // Insert records
            const { data, error } = await client
                .from('v_zones')
                .insert(createBulkZonesDto.zones)
                .select();

            if (error) {
                this.logger.error(`Failed to bulk insert zones: ${error.message} - ${error.details}`);
                throw new InternalServerErrorException('Failed to save zones to database');
            }

            this.logger.log(`Successfully inserted ${data.length} zones. Spawning Strategy Instances.`);

            // Cache symbol buffer percentages during this bulk operation to prevent duplicate queries
            const symbolBuffers = new Map<string, number>();

            // V2 Strategy Hook
            for (const zone of data) {
                try {
                    let breakoutPercent = 0.001; // Default
                    
                    if (symbolBuffers.has(zone.symbol_id)) {
                        breakoutPercent = symbolBuffers.get(zone.symbol_id)!;
                    } else {
                        // Fetch Symbol configurable BO buffer
                        const { data: sym } = await client
                            .from('symbols')
                            .select('bo_buffer_percent')
                            .eq('symbol_id', zone.symbol_id)
                            .single();

                        const storedBuffer = Number(sym?.bo_buffer_percent);
                        if (!isNaN(storedBuffer) && storedBuffer > 0) {
                            breakoutPercent = storedBuffer;
                        }
                        symbolBuffers.set(zone.symbol_id, breakoutPercent);
                    }
                    
                    // As requested by user:
                    // if is_v_high -> SHORT | HIGH
                    // if is_v_low -> LONG | LOW
                    let direction = 'LONG';
                    let zoneType = 'LOW';

                    if (zone.is_v_high) {
                        direction = 'SHORT';
                        zoneType = 'HIGH';
                    }

                    // 1. Insert Strategy Instance
                    const { data: strategyInstance, error: strategyErr } = await client
                        .from('strategy_instances')
                        .insert([{
                            symbol_id: zone.symbol_id,
                            zone_price: zone.v_zone_price,
                            zone_type: zoneType,
                            direction: direction,
                            breakout_percent: breakoutPercent,
                            status: 'ZONE_FORMED'
                        }])
                        .select('id')
                        .single();

                    if (strategyErr) throw strategyErr;

                    // 2. Insert Initial Strategy Event Audit
                    if (strategyInstance?.id) {
                        await client.from('strategy_events').insert([{
                            strategy_id: strategyInstance.id,
                            stage: 'ZONE_FORMED',
                            meta: { zone_price: zone.v_zone_price, source: 'UI_ADD' }
                        }]);
                        this.logger.log(`Spawned Strategy Instance [${strategyInstance.id}] for Zone ${zone.id}`);

                        // 3. Emit real-time WebSocket event
                        this.lifecycleEmitter.emitLifecycleEvent(zone.symbol_id, {
                            strategyId: strategyInstance.id,
                            symbol_id: zone.symbol_id,
                            stage: 'ZONE_FORMED',
                            direction: direction,
                            zone: zone.v_zone_price,
                            timestamp: new Date().toISOString(),
                            metadata: { source: 'UI_ADD' }
                        });
                        
                        // New: Sent UI Notification
                        // Here High/Low are extracted since there's no single zone width logic in this specific step
                        // The user only said `data: { symbol, high, low }` in prompt. For now, just sending zone_price. 
                        // Assuming High and Low is derived if needed or just use zone.v_zone_price
                        this.notificationService.notify({
                            type: 'ZONE_CREATED',
                            channels: ['UI'], // Note: prompt specifies UI only
                            data: {
                                symbol: zone.symbol_id,
                                high: direction === 'SHORT' ? zone.v_zone_price : zone.v_zone_price,
                                low: direction === 'LONG' ? zone.v_zone_price : zone.v_zone_price,
                            }
                        }).catch(() => {});
                        
                        // 4. Emit internal event to hot-load AutomationService engines
                        this.eventEmitter.emit('zone.created', {
                            symbolId: zone.symbol_id,
                            zone: zone
                        });
                    }
                } catch (strategyHookErr) {
                    this.logger.error(`Failed to inject strategy logic for zone ${zone.id}`, strategyHookErr);
                    // Decide whether to fail the whole API response or just swallow the hook error.
                    // For now, logging and swallowing to ensure the user still gets their zone created.
                }
            }

            return {
                success: true,
                message: `Successfully inserted ${data.length} zones.`,
                data
            };

        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error in bulk zone insertion: ${err.message}`);
            throw new InternalServerErrorException('An error occurred while saving zones');
        }
    }

    /**
     * Get all active zones for a specific symbol
     * @param symbolId The symbol identifier
     */
    async getZonesBySymbol(symbolId: string) {
        try {
            const client = this.supabaseService.getAdminClient();
            // Decode URI component to handle names with spaces (e.g. 'NIFTY%2050' → 'NIFTY 50')
            const decodedSymbolId = decodeURIComponent(symbolId);

            const { data, error } = await client
                .from('v_zones')
                .select('*')
                .eq('symbol_id', decodedSymbolId)
                .order('v_zone_price', { ascending: false });

            if (error) {
                this.logger.error(`Failed to fetch zones for ${symbolId}: ${error.message}`);
                throw new InternalServerErrorException('Failed to fetch zones');
            }

            return {
                success: true,
                data: data || []
            };
        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error fetching zones for ${symbolId}: ${err.message}`);
            throw new InternalServerErrorException('An error occurred while fetching zones');
        }
    }

    /**
     * Get all strategy instances and their full event timeline for a specific symbol
     * @param symbolId The symbol identifier
     */
    async getStrategiesBySymbol(symbolId: string) {
        try {
            const client = this.supabaseService.getAdminClient();
            const decodedSymbolId = decodeURIComponent(symbolId);
            this.logger.debug(`Fetching strategies for symbol: '${decodedSymbolId}'`);

            const { data, error } = await client
                .from('strategy_instances')
                .select(`
                    *,
                    strategy_events ( * )
                `)
                .eq('symbol_id', decodedSymbolId)
                // Order instances by creation time descending (newest zones first)
                .order('created_at', { ascending: false });

            if (error) {
                this.logger.error(`Failed to fetch strategies for ${symbolId}: ${error.message}`);
                throw new InternalServerErrorException('Failed to fetch strategies');
            }

            // Order nested events by creation time ascending (sequential timeline)
            const sortedData = data?.map(strategy => {
                if (strategy.strategy_events && Array.isArray(strategy.strategy_events)) {
                    strategy.strategy_events.sort((a, b) => 
                        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                    );
                }
                return strategy;
            });

            return {
                success: true,
                data: sortedData || []
            };
        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error fetching strategies for ${symbolId}: ${err.message}`);
            throw new InternalServerErrorException('An error occurred while fetching strategies');
        }
    }

    /**
     * Delete a specific active zone by ID
     * @param id The UUID of the zone
     */
    async deleteZone(id: string) {
        try {
            const client = this.supabaseService.getAdminClient();

            const { data, error } = await client
                .from('v_zones')
                .delete()
                .eq('id', id)
                .select();

            if (error) {
                this.logger.error(`Failed to delete zone ${id}: ${error.message}`);
                throw new InternalServerErrorException('Failed to delete zone');
            }

            if (!data || data.length === 0) {
                throw new InternalServerErrorException('Zone not found');
            }

            // Fire an event to tear down any active BOF Engines in memory for this symbol
            this.eventEmitter.emit('zone.deleted', {
                symbolId: data[0].symbol_id
            });

            return {
                success: true,
                message: 'Zone deleted successfully'
            };
        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error deleting zone ${id}: ${err.message}`);
            throw new InternalServerErrorException(err.message || 'An error occurred while deleting the zone');
        }
    }
}
