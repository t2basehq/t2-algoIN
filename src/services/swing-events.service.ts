/**
 * Swing Events Service
 * Emits events when swing data is updated
 * Uses Node.js EventEmitter for event broadcasting
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventEmitter } from 'events';

export interface SwingUpdatedEvent {
    orderId: string;
    s1_sp_data: number | null;
    s2_sp_data: number | null;
    is_s2: boolean;
    exchangeSegment?: string;
    securityId?: string;
    timestamp: Date;
}

@Injectable()
export class SwingEventsService implements OnModuleInit {
    private readonly logger = new Logger(SwingEventsService.name);
    private readonly eventEmitter: EventEmitter;

    constructor() {
        this.eventEmitter = new EventEmitter();
        // Set max listeners to prevent memory leaks
        this.eventEmitter.setMaxListeners(50);
    }

    onModuleInit() {
        this.logger.log('SwingEventsService initialized');
    }

    /**
     * Emit swing:updated event
     */
    emitSwingUpdated(event: SwingUpdatedEvent): void {
        try {
            this.eventEmitter.emit('swing:updated', event);
            this.logger.log(
                `📢 Emitted swing:updated event for order ${event.orderId} (S1: ${event.s1_sp_data}, S2: ${event.s2_sp_data}, is_s2: ${event.is_s2})`,
            );
        } catch (error: any) {
            this.logger.error(
                `Failed to emit swing:updated event: ${error.message}`,
                error,
            );
        }
    }

    /**
     * Subscribe to swing:updated events
     */
    onSwingUpdated(callback: (event: SwingUpdatedEvent) => void): void {
        this.eventEmitter.on('swing:updated', callback);
    }

    /**
     * Remove listener for swing:updated events
     */
    offSwingUpdated(callback: (event: SwingUpdatedEvent) => void): void {
        this.eventEmitter.off('swing:updated', callback);
    }

    /**
     * Get event emitter instance (for direct access if needed)
     */
    getEventEmitter(): EventEmitter {
        return this.eventEmitter;
    }
}

