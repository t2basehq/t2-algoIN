import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

@Injectable()
export class MockPriceService {
    private readonly logger = new Logger(MockPriceService.name);
    private intervals: Map<string, NodeJS.Timeout> = new Map();

    constructor(private readonly eventEmitter: EventEmitter2) {}

    start(symbol: string, scenario: number[], intervalMs: number) {
        if (this.intervals.has(symbol)) {
            this.logger.warn(`Mock symbol ${symbol} is already running a scenario. Defaulting to exact restart.`);
            this.stop(symbol);
        }

        this.logger.log(`Starting MOCK price stream for ${symbol}. Interval: ${intervalMs}ms. Steps: ${scenario.length}`);

        let currentIndex = 0;
        const interval = setInterval(() => {
            const price = scenario[currentIndex];
            
            // Emit the tick event
            this.eventEmitter.emit('price.tick', {
                symbolId: symbol,
                price: price,
                timestamp: Date.now()
            });

            currentIndex++;

            // Stop automatically when scenario ends
            if (currentIndex >= scenario.length) {
                this.logger.log(`Mock scenario for ${symbol} completed.`);
                this.stop(symbol);
            }
        }, intervalMs);

        this.intervals.set(symbol, interval);
    }

    stop(symbol: string) {
        const interval = this.intervals.get(symbol);
        if (interval) {
            clearInterval(interval);
            this.intervals.delete(symbol);
            this.logger.log(`Stopped MOCK price stream for ${symbol}`);
        }
    }
}

