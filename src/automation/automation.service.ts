import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PriceFeedService } from '../price/price-feed.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { ZonesService } from '../zones/zones.service.js';
import { BofEngine } from '../engine/bof.engine.js';
import { BofConfig } from '../engine/engine.types.js';

@Injectable()
export class AutomationService implements OnModuleInit {
    private readonly logger = new Logger(AutomationService.name);
    private activeEngines: Map<string, BofEngine[]> = new Map();

    constructor(
        private readonly priceFeedService: PriceFeedService,
        private readonly supabaseService: SupabaseService,
        private readonly zonesService: ZonesService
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

                            const engine = new BofEngine(config);
                            engines.push(engine);
                        } catch (e) {
                            this.logger.error(`Failed to initialize engine for ${symbolId} zone ${zone.id}:`, e);
                        }
                    }

                    if (engines.length > 0) {
                        this.activeEngines.set(symbolId, engines);

                        // Attach price handler forwarding to BofEngines
                        this.priceFeedService.subscribe(symbolId, (tick) => {
                            const symbolEngines = this.activeEngines.get(tick.symbolId) || [];
                            for (const engine of symbolEngines) {
                                engine.processTick(tick);
                            }
                        });
                    }
                }
            }
        } catch (error) {
            this.logger.error('Error during automation initialization:', error);
        }
    }
}
