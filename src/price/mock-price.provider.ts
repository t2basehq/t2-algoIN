import { Injectable, Logger } from '@nestjs/common';
import { IPriceProvider, Tick } from './price-provider.interface.js';

@Injectable()
export class MockPriceProvider implements IPriceProvider {
    private readonly logger = new Logger(MockPriceProvider.name);
    private intervals: Map<string, NodeJS.Timeout> = new Map();
    private callbacks: Array<(tick: Tick) => void> = [];
    private currentPrices: Map<string, number> = new Map();

    start(symbolId: string): void {
        if (this.intervals.has(symbolId)) {
            this.logger.warn(`MockPriceProvider already started for ${symbolId}`);
            return;
        }

        this.logger.log(`Starting MockPriceProvider for ${symbolId}`);
        // Start simulated price at an arbitrary level, e.g., 100
        this.currentPrices.set(symbolId, 100);

        const interval = setInterval(() => {
            let price = this.currentPrices.get(symbolId) || 100;
            // Simulate an increasing price tick-by-tick to eventually hit breakout
            price += Math.random() * 2;
            this.currentPrices.set(symbolId, price);

            const tick: Tick = {
                symbolId,
                price,
                timestamp: Date.now()
            };

            this.callbacks.forEach(cb => cb(tick));
        }, 300);

        this.intervals.set(symbolId, interval);
    }

    stop(): void {
        this.logger.log('Stopping MockPriceProvider');
        this.intervals.forEach(interval => clearInterval(interval));
        this.intervals.clear();
        this.callbacks = [];
    }

    onTick(callback: (tick: Tick) => void): void {
        this.callbacks.push(callback);
    }
}
