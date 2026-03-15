import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { SupabaseService } from '../services/supabase.service.js';
import { ZonesService } from '../zones/zones.service.js';
import { BofEngine } from '../engine/bof.engine.js';
import { BofConfig } from '../engine/engine.types.js';
import { LifecycleEmitterService } from './websocket/lifecycle-emitter.service.js';

@Injectable()
export class AutomationService implements OnModuleInit {
    private readonly logger = new Logger(AutomationService.name);
    private activeEngines: Map<string, BofEngine[]> = new Map();
    // Global tracking for engine types (e.g., 'BOF', 'EMA')
    private globalEngineState: Map<string, boolean> = new Map([
        ['BOF', false],
        ['EMA', false]
    ]);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly zonesService: ZonesService,
        private readonly eventEmitter: EventEmitter2,
        private readonly lifecycleEmitter: LifecycleEmitterService
    ) {}

    async onModuleInit() {
        this.logger.log('AutomationModule Initialized. Waiting for manual engine START requests.');
        // Removed blind booting of initializeAutomation()
    }

    // --- Master Global Control API ---

    public isEngineActive(engineType: string): boolean {
        return !!this.globalEngineState.get(engineType.toUpperCase());
    }

    public async startEngine(engineType: string) {
        const type = engineType.toUpperCase();
        if (this.globalEngineState.get(type)) {
            this.logger.warn(`Engine ${type} is already running.`);
            return;
        }

        this.globalEngineState.set(type, true);
        this.logger.log(`Global Engine State: ${type} is now ON. Booting instances...`);

        if (type === 'BOF') {
            await this.initializeAutomation();
        }
        // Support for EMA or others can be added here
    }

    public async stopEngine(engineType: string) {
        const type = engineType.toUpperCase();
        if (!this.globalEngineState.get(type)) {
            this.logger.warn(`Engine ${type} is already stopped.`);
            return;
        }

        this.globalEngineState.set(type, false);
        this.logger.log(`Global Engine State: ${type} is now OFF. Destroying instances...`);

        if (type === 'BOF') {
            // Destroy all active BOF engine maps so Garbage Collector can clean them up instantly
            this.activeEngines.clear();
            this.logger.log('All BOF Engine instances destroyed from memory.');
        }
    }

    // --- Internal Logistics ---

    private async initializeAutomation() {
        try {
            const symbols = await this.supabaseService.searchSymbols();
            
            for (const symbol of symbols) {
                // Determine bo_buffer_percent from symbol, fallback to 0.001 (0.1%) if absent
                const storedBuffer = Number((symbol as any).bo_buffer_percent);
                const bufferPercent = !isNaN(storedBuffer) && storedBuffer > 0 ? storedBuffer : 0.001;

                // Identify the symbol ID property (handles different shape of searchSymbols results)
                const s = symbol as any;
                const symbolId = s.symbol_id || s.id || s.name || s.symbol;
                
                if (!symbolId) continue;

                await this.reloadEnginesForSymbol(symbolId, bufferPercent);
            }
        } catch (error) {
            this.logger.error('Error during automation initialization:', error);
        }
    }

    private async reloadEnginesForSymbol(symbolId: string, bufferPercent: number = 0.001) {
        try {
            const client = this.supabaseService.getAdminClient();
            const { data: activeStrategies, error: fetchErr } = await client
                .from('strategy_instances')
                .select('*')
                .eq('symbol_id', symbolId)
                .in('status', ['ZONE_FORMED', 'PRICE_APPROACHING']);

            if (fetchErr) {
                this.logger.error(`Failed to fetch active strategies for ${symbolId}:`, fetchErr);
                return;
            }

            // Always clear existing runtime engines for this symbol before reloading
            this.activeEngines.delete(symbolId);

            if (activeStrategies && activeStrategies.length > 0) {
                this.logger.log(`Setting up Phase 1 BOF Engine for ${symbolId} with ${activeStrategies.length} active strategies. Buffer: ${bufferPercent}`);
                
                const engines: BofEngine[] = [];

                for (const strategy of activeStrategies) {
                    try {
                        const priceLevel = Number(strategy.zone_price);
                        if (isNaN(priceLevel)) continue;

                        const config: BofConfig = {
                            strategyId: strategy.id,
                            bufferPercent: Number(strategy.breakout_percent) || bufferPercent
                        };

                        const isHigh = strategy.zone_type === 'HIGH';
                        if (isHigh) {
                            config.zoneHigh = priceLevel; 
                        } else {
                            config.zoneLow = priceLevel; 
                        }

                        const engine = new BofEngine(config, this.eventEmitter);
                        engines.push(engine);
                    } catch (e) {
                        this.logger.error(`Failed to initialize engine for ${symbolId} strategy ${strategy.id}:`, e);
                    }
                }

                if (engines.length > 0) {
                    this.activeEngines.set(symbolId, engines);
                }
            }
        } catch (error) {
            this.logger.error(`Error reloading engines for ${symbolId}:`, error);
        }
    }

    @OnEvent('price.tick')
    handlePriceTick(tick: { symbolId: string, price: number, timestamp: number }) {
        if (!this.globalEngineState.get('BOF')) return; // Drop tick if global engine is OFF

        const symbolEngines = this.activeEngines.get(tick.symbolId) || [];
        
        if (symbolEngines.length === 0) {
            this.logger.debug(`[IGNORED MOCK TICK] ${tick.symbolId} | ${tick.price} (No active zones found in DB for this symbol)`);
            return;
        }

        for (const engine of symbolEngines) {
            engine.processTick(tick);
        }
    }

    @OnEvent('zone.created')
    async handleZoneCreated(payload: { symbolId: string, zone: any, strategyId: string }) {
        if (!this.globalEngineState.get('BOF')) {
            this.logger.debug(`Ignored hot-load event for zone creation on ${payload.symbolId}: BOF Engine is globally OFF.`);
            return;
        }

        const { symbolId, zone, strategyId } = payload;
        if (!strategyId) return;
        this.logger.log(`Received hot-load event for new strategy ${strategyId} on symbol ${symbolId}`);
        
        try {
            const client = this.supabaseService.getAdminClient();
            
            const { data: sym } = await client
                .from('symbols')
                .select('bo_buffer_percent')
                .eq('symbol_id', symbolId)
                .single();

            const storedBuffer = Number(sym?.bo_buffer_percent);
            const bufferPercent = !isNaN(storedBuffer) && storedBuffer > 0 ? storedBuffer : 0.001;

            const priceLevel = Number(zone.v_zone_price);
            if (isNaN(priceLevel)) return;

            const config: BofConfig = {
                strategyId: strategyId,
                bufferPercent: bufferPercent
            };

            const isHigh = zone.is_v_high;
            if (isHigh) {
                config.zoneHigh = priceLevel; 
            } else {
                config.zoneLow = priceLevel; 
            }

            const engine = new BofEngine(config, this.eventEmitter);
            
            // Push to active map
            if (!this.activeEngines.has(symbolId)) {
                this.activeEngines.set(symbolId, []);
            }
            this.activeEngines.get(symbolId)!.push(engine);

            this.logger.log(`Hot-loaded BOF Engine for ${symbolId} linked to Strategy [${strategyId}]`);
        } catch (e) {
            this.logger.error(`Failed to hot-load engine for ${symbolId}:`, e);
        }
    }

    @OnEvent('zone.deleted')
    async handleZoneDeleted(payload: { symbolId: string }) {
        if (!this.globalEngineState.get('BOF')) return;
        if (!payload.symbolId) return;
        this.logger.log(`Received zone.deleted event for symbol ${payload.symbolId}. Reloading engines to clear stale states.`);
        await this.reloadEnginesForSymbol(payload.symbolId);
    }

    @OnEvent('mock.reset')
    async handleMockReset(payload: { symbolId: string, strategyId?: string }) {
        if (!payload.symbolId) return;
        this.logger.log(`Received mock.reset event for symbol ${payload.symbolId}. Purging strategy state...`);
        
        if (!this.globalEngineState.get('BOF')) {
            this.logger.debug('Skipping runtime engine reload for mock reset since global BOF engine is OFF.');
        }
        
        try {
            const client = this.supabaseService.getAdminClient();
            
            // If strategyId targets a specific one, reset only that. Otherwise reset all for symbol.
            if (payload.strategyId) {
                await client.from('strategy_events').delete().eq('strategy_id', payload.strategyId);
                await client.from('strategy_instances').update({ status: 'ZONE_FORMED' }).eq('id', payload.strategyId);
                
                // Blast the reset logic via websocket individually so the UI slides back to Stage 0
                this.lifecycleEmitter.emitLifecycleEvent(payload.symbolId, {
                    strategyId: payload.strategyId,
                    symbol_id: payload.symbolId,
                    stage: 'ZONE_FORMED',
                    timestamp: new Date().toISOString()
                });
            } else {
                // Bulk reset all strategies on the symbol
                const { data: strategies } = await client.from('strategy_instances').select('id').eq('symbol_id', payload.symbolId);
                if (strategies) {
                    const ids = strategies.map(s => s.id);
                    await client.from('strategy_events').delete().in('strategy_id', ids);
                    await client.from('strategy_instances').update({ status: 'ZONE_FORMED' }).eq('symbol_id', payload.symbolId);
                }
            }

            // Flush memory engines and instantly hot load the ZONE_FORMED strategies securely
            if (this.globalEngineState.get('BOF')) {
                await this.reloadEnginesForSymbol(payload.symbolId);
            }
            this.logger.log(`Mock reset complete for symbol ${payload.symbolId}`);
        } catch (e) {
            this.logger.error(`Failed to handle mock.reset for symbol ${payload.symbolId}:`, e);
        }
    }

    @OnEvent('price.approaching')
    async handlePriceApproaching(payload: { strategyId: string, symbolId: string, price: number, target: number, timestamp: number }) {
        if (!payload.strategyId) return;
        this.logger.log(`[Event: price.approaching] Strategy ${payload.strategyId} for ${payload.symbolId} approached target ${payload.target}. Updating DB and UI.`);
        
        try {
            const client = this.supabaseService.getAdminClient();
            await client.from('strategy_instances')
                .update({ status: 'PRICE_APPROACHING' })
                .eq('id', payload.strategyId);
            
            await client.from('strategy_events')
                .insert([{
                    strategy_id: payload.strategyId,
                    stage: 'PRICE_APPROACHING',
                    meta: { price: payload.price, target: payload.target, event: 'price.approaching' }
                }]);
                
            this.lifecycleEmitter.emitLifecycleEvent(payload.symbolId, {
                strategyId: payload.strategyId,
                symbol_id: payload.symbolId,
                stage: 'PRICE_APPROACHING',
                price: payload.price,
                timestamp: new Date(payload.timestamp).toISOString()
            });
        } catch (e) {
            this.logger.error(`Failed to handle price.approaching for strategy ${payload.strategyId}:`, e);
        }
    }

    @OnEvent('breakout.detected')
    async handleBreakoutDetected(payload: { strategyId: string, symbolId: string, price: number, message: string, timestamp: number }) {
        if (!payload.strategyId) return;
        this.logger.log(`[Event: breakout.detected] Strategy ${payload.strategyId} for ${payload.symbolId} detected breakout at ${payload.price}. Updating DB and UI.`);
        
        try {
            const client = this.supabaseService.getAdminClient();
            await client.from('strategy_instances')
                .update({ status: 'BREAKOUT_DETECTED' })
                .eq('id', payload.strategyId);
            
            await client.from('strategy_events')
                .insert([{
                    strategy_id: payload.strategyId,
                    stage: 'BREAKOUT_DETECTED',
                    meta: { price: payload.price, message: payload.message, event: 'breakout.detected' }
                }]);
                
            this.lifecycleEmitter.emitLifecycleEvent(payload.symbolId, {
                strategyId: payload.strategyId,
                symbol_id: payload.symbolId,
                stage: 'BREAKOUT_DETECTED',
                price: payload.price,
                timestamp: new Date(payload.timestamp).toISOString()
            });
        } catch (e) {
            this.logger.error(`Failed to handle breakout.detected for strategy ${payload.strategyId}:`, e);
        }
    }
}
