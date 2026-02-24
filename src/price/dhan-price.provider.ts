import { Injectable, Logger } from '@nestjs/common';
import { IPriceProvider, Tick } from './price-provider.interface.js';

@Injectable()
export class DhanPriceProvider implements IPriceProvider {
    private readonly logger = new Logger(DhanPriceProvider.name);

    constructor() {
        this.logger.log('LIVE provider initialized');
    }

    start(symbolId: string): void {
        this.logger.log(`DhanPriceProvider start stub for ${symbolId}`);
    }

    stop(): void {
        this.logger.log('DhanPriceProvider stop stub');
    }

    onTick(callback: (tick: Tick) => void): void {
        // Stub implementation
    }
}
