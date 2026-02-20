import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Tick } from '../price/price-provider.interface.js';
import { EngineState, BofConfig } from './engine.types.js';

export class BofEngine {
    private readonly logger = new Logger(BofEngine.name);
    private state: EngineState = EngineState.IDLE;

    private breakoutLevel: number | null = null;
    private isBullish: boolean = false;

    constructor(
        private readonly config: BofConfig,
        private readonly eventEmitter?: EventEmitter2 // Optional since it's instantiated manually sometimes
    ) {
        this.initialize();
    }

    private initialize() {
        if (this.config.zoneHigh) {
            this.isBullish = true;
            this.breakoutLevel = this.config.zoneHigh;
            this.logger.log(`Initialized Bullish BOF Engine: ZoneHigh=${this.config.zoneHigh}, BreakoutLevel=${this.breakoutLevel}`);
        } else if (this.config.zoneLow) {
            this.isBullish = false;
            this.breakoutLevel = this.config.zoneLow;
            this.logger.log(`Initialized Bearish BOF Engine: ZoneLow=${this.config.zoneLow}, BreakoutLevel=${this.breakoutLevel}`);
        } else {
            throw new Error('BOF Engine requires either zoneHigh or zoneLow');
        }
    }

    processTick(tick: { symbolId: string, price: number, timestamp: number }) {
        if (this.state !== EngineState.IDLE) {
            // Already detected breakout, do not reset automatically (Phase 1 constraint)
            return;
        }

        if (this.breakoutLevel === null) return;

        // Requirement: log on each tick: [MOCK TICK] SYMBOL | PRICE
        this.logger.log(`[MOCK TICK] ${tick.symbolId} | ${tick.price}`);

        let breakoutTriggered = false;

        if (this.isBullish) {
            if (tick.price >= this.breakoutLevel) breakoutTriggered = true;
        } else {
            if (tick.price <= this.breakoutLevel) breakoutTriggered = true;
        }

        if (breakoutTriggered) {
            this.state = EngineState.BREAKOUT_DETECTED;
            const logMsg = `[BREAKOUT DETECTED] ${tick.symbolId} | ${tick.price}`;
            this.logger.log(logMsg);
            
            if (this.eventEmitter) {
                this.eventEmitter.emit('breakout.detected', {
                    symbolId: tick.symbolId,
                    price: tick.price,
                    timestamp: tick.timestamp,
                    message: logMsg
                });
            }
        }
    }


    getState(): EngineState {
        return this.state;
    }
}
