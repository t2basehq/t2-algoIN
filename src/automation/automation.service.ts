import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { SupabaseService } from '../services/supabase.service.js';
import { ZonesService } from '../zones/zones.service.js';
import { BofEngine } from '../engine/bof.engine.js';
import { BofConfig } from '../engine/engine.types.js';

@Injectable()
export class AutomationService implements OnModuleInit {
    private readonly logger = new Logger(AutomationService.name);
    private activeEngines: Map<string, BofEngine[]> = new Map();

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly zonesService: ZonesService,
        private readonly eventEmitter: EventEmitter2
    ) {}

    async onModuleInit() {
        this.logger.log('Starting Automation Foundation Phase 1...');
        
        // Wait briefly for db initialization (Supabase service initialization might be async)
        setTimeout(() => {
            this.initializeAutomation().catch(err => {
                this.logger.error('Failed to initialize automation:', err);
            });
        }, 1000);
    }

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

                const zonesResponse = await this.zonesService.getZonesBySymbol(symbolId);
                const activeZones = zonesResponse.data;

                if (activeZones && activeZones.length > 0) {
                    this.logger.log(`Setting up Phase 1 BOF Engine for ${symbolId} with ${activeZones.length} active zones. Buffer: ${bufferPercent}`);
                    
                    const engines: BofEngine[] = [];

                    for (const zone of activeZones) {
                        try {
                            const priceLevel = Number(zone.v_zone_price);
                            if (isNaN(priceLevel)) continue;

                            const config: BofConfig = {
                                bufferPercent: bufferPercent
                            };

                            // Assume 'Supply' uses zoneLow for a bearish breakdown, else rely on zoneHigh for bullish breakout
                            const isSupply = zone.type?.toLowerCase() === 'supply';
                            if (isSupply) {
                                config.zoneLow = priceLevel; 
                            } else {
                                config.zoneHigh = priceLevel; 
                            }

                            const engine = new BofEngine(config, this.eventEmitter);
                            engines.push(engine);
                        } catch (e) {
                            this.logger.error(`Failed to initialize engine for ${symbolId} zone ${zone.id}:`, e);
                        }
                    }

                    if (engines.length > 0) {
                        this.activeEngines.set(symbolId, engines);
                    }
                }
            }
        } catch (error) {
            this.logger.error('Error during automation initialization:', error);
        }
    }

    @OnEvent('price.tick')
    handlePriceTick(tick: { symbolId: string, price: number, timestamp: number }) {
        const symbolEngines = this.activeEngines.get(tick.symbolId) || [];
        
        if (symbolEngines.length === 0) {
            this.logger.debug(`[IGNORED MOCK TICK] ${tick.symbolId} | ${tick.price} (No active zones found in DB for this symbol)`);
            return;
        }

        for (const engine of symbolEngines) {
            engine.processTick(tick);
        }
    }
}
