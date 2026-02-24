import { Injectable, Inject, Logger } from '@nestjs/common';
import type { IPriceProvider, Tick } from './price-provider.interface.js';

export const PRICE_PROVIDER = 'PRICE_PROVIDER';

@Injectable()
export class PriceFeedService {
    private readonly logger = new Logger(PriceFeedService.name);

    constructor(
        @Inject(PRICE_PROVIDER) private readonly provider: IPriceProvider
    ) {}

    subscribe(symbolId: string, callback: (tick: Tick) => void): void {
        this.logger.log(`Subscribing to price feed for ${symbolId}`);
        this.provider.onTick(callback);
        this.provider.start(symbolId);
    }

    stop(): void {
        this.provider.stop();
    }
}
