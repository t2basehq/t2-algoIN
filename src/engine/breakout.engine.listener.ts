import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BreakoutService } from './breakout.service.js';
import { EngineEvents } from '../sessions/session.events.js';
import type { EngineBreakoutDetectedPayload } from '../sessions/session.events.js';

@Injectable()
export class BreakoutEngineListener {
    private readonly logger = new Logger(BreakoutEngineListener.name);

    constructor(private readonly breakoutService: BreakoutService) {}

    @OnEvent(EngineEvents.BREAKOUT_DETECTED)
    async handleBreakout(payload: EngineBreakoutDetectedPayload) {
        this.logger.log(`[Event: EngineEvents.BREAKOUT_DETECTED] Forwarding payload to BreakoutService`);
        try {
            await this.breakoutService.handleBreakout(payload);
        } catch (error: any) {
            this.logger.error(`Failed to handle breakout via event listener: ${error.message}`);
        }
    }
}
