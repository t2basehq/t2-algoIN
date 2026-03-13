import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { DhanHQWebSocketService } from './dhanhq-websocket.service.js';
import { RedisService } from '../redis/redis.service.js';
import { InstrumentDto, TickerPacketDto } from '../common/dto/dhanhq.dto.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class TickStreamService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(TickStreamService.name);

    // In-memory cache for ultra-fast lookup during breakout evaluation
    // Key: securityId string -> Value: last price number
    private readonly priceCache = new Map<string, number>();

    private unsubscribeWs: (() => void) | null = null;

    constructor(
        private readonly dhanWs: DhanHQWebSocketService,
        private readonly redisService: RedisService,
        private readonly eventEmitter: EventEmitter2,
        private readonly notificationService: NotificationService,
    ) {}

    onModuleInit() {
        this.logger.log('Initializing TickStreamService Memory Cache');
        this.unsubscribeWs = this.dhanWs.onMarketData(this.handleMarketData.bind(this));
    }

    onModuleDestroy() {
        if (this.unsubscribeWs) {
            this.unsubscribeWs();
        }
    }

    /**
     * Subscribe to instruments via websocket
     */
    async subscribe(instruments: InstrumentDto[], userId: string) {
        if (!userId) {
            this.logger.error('TickStreamService.subscribe requires a valid userId');
            return;
        }

        try {
            // Await the singleton connection promise to ensure socket is open before proceeding
            await this.dhanWs.connect(userId);

            // Force subscription only after connection resolves globally
            this.dhanWs.subscribe(instruments);
            
            const logStr = instruments.map(i => `${i.ExchangeSegment}:${i.SecurityId}`).join(', ');
            this.logger.log(`[TickStreamService] Requested subscription for: ${logStr}`);
        } catch (error: any) {
            this.logger.error(`Failed to subscribe instruments:`, error);

            // Send Telegram alert via BullMQ notification queue
            const instrumentList = instruments.map(i => `${i.ExchangeSegment}:${i.SecurityId}`).join(', ');
            const errorMsg = error?.message || 'Unknown error';
            this.notificationService.enqueueNotification({
                userId,
                event_type: 'INSTRUMENT_SUBSCRIBE_FAILED',
                level: 'ERROR',
                message: `🚨 Instrument Subscribe Failed\n\nError: ${errorMsg}\nInstruments: ${instrumentList}`,
                metadata: {
                    instruments: instrumentList,
                    error: errorMsg,
                    timestamp: new Date().toISOString(),
                },
            }).catch(err => {
                this.logger.error(`Failed to enqueue subscribe failure notification: ${err.message}`);
            });
        }
    }

    /**
     * Intercepts incoming global market data ticks to update cache
     */
    private handleMarketData(data: any) {
        if (!data || !data.securityId || data.lastTradedPrice === undefined) {
            return;
        }

        const securityIdStr = String(data.securityId);
        const price = data.lastTradedPrice;

        // 1. Update In-Memory Cache (Primary Source for Execution)
        this.priceCache.set(securityIdStr, price);

        // 2. Broadcast Tick for Trade Monitor and others
        this.eventEmitter.emit('MARKET_TICK', { securityId: securityIdStr, price });

        // 3. Optionally Mirror to Redis (Fallback)
        // Fire and forget without blocking memory stream processing
        this.redisService.getClient().set(
            `price:${securityIdStr}`,
            JSON.stringify({ ltp: price, timestamp: new Date().toISOString() }),
            'EX',
            300 // 5 minute TTL
        ).catch(e => {
            // Silent catch to prevent console flood
        });
    }

    /**
     * Retrieve the latest known price from memory cache instantly
     */
    getPriceFromMemory(securityId: string): number | undefined {
        return this.priceCache.get(securityId);
    }
}
