import { Injectable, Logger } from '@nestjs/common';
import { AutomationLifecycleGateway } from './automation-lifecycle.gateway.js';
import { LifecycleEventDto } from './lifecycle-event.dto.js';

@Injectable()
export class LifecycleEmitterService {
    private readonly logger = new Logger(LifecycleEmitterService.name);

    constructor(private readonly gateway: AutomationLifecycleGateway) {}

    /**
     * Emits a lifecycle update event only to clients listening to specific symbol room
     */
    emitLifecycleEvent(symbol_id: string, payload: LifecycleEventDto) {
        const roomName = `symbol:${symbol_id}`;
        
        try {
            this.gateway.server.to(roomName).emit('lifecycle_update', payload);
            this.logger.debug(`Emitted lifecycle event [${payload.stage}] to room [${roomName}]`);
        } catch (error) {
            this.logger.error(`Failed to emit lifecycle event for ${symbol_id}: ${(error as Error).message}`);
        }
    }
}
