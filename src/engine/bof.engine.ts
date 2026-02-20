import { Logger } from '@nestjs/common';
import { Tick } from '../price/price-provider.interface.js';
import { EngineState, BofConfig } from './engine.types.js';

export class BofEngine {
    private readonly logger = new Logger(BofEngine.name);
    private state: EngineState = EngineState.IDLE;

    private breakoutLevel: number | null = null;
    private isBullish: boolean = false;

    constructor(private readonly config: BofConfig) {
        this.initialize();
    }

    private initialize() {
        if (this.config.zoneHigh) {
            this.isBullish = true;
            const buffer = this.config.zoneHigh * this.config.bufferPercent;
            this.breakoutLevel = this.config.zoneHigh + buffer;
            this.logger.log(`Initialized Bullish BOF Engine: ZoneHigh=${this.config.zoneHigh}, buffer=${buffer}, BreakoutLevel=${this.breakoutLevel}`);
        } else if (this.config.zoneLow) {
            this.isBullish = false;
            const buffer = this.config.zoneLow * this.config.bufferPercent;
            this.breakoutLevel = this.config.zoneLow - buffer;
            this.logger.log(`Initialized Bearish BOF Engine: ZoneLow=${this.config.zoneLow}, buffer=${buffer}, BreakoutLevel=${this.breakoutLevel}`);
        } else {
            throw new Error('BOF Engine requires either zoneHigh or zoneLow');
        }
    }

    processTick(tick: Tick) {
        if (this.state !== EngineState.IDLE) {
            // Already detected breakout, do not reset automatically (Phase 1 constraint)
            return;
        }

        if (this.breakoutLevel === null) return;

        if (this.isBullish) {
            if (tick.price >= this.breakoutLevel) {
                this.state = EngineState.BREAKOUT_DETECTED;
                this.logger.log(`[BREAKOUT DETECTED] at price ${tick.price} (BreakoutLevel: ${this.breakoutLevel})`);
            }
        } else {
            if (tick.price <= this.breakoutLevel) {
                this.state = EngineState.BREAKOUT_DETECTED;
                this.logger.log(`[BREAKOUT DETECTED] at price ${tick.price} (BreakoutLevel: ${this.breakoutLevel})`);
            }
        }
    }

    getState(): EngineState {
        return this.state;
    }
}
