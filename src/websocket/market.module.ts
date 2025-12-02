/**
 * Market WebSocket Module
 */

import { Module } from '@nestjs/common';
import { MarketGateway } from './market.gateway.js';
import { CoreModule } from '../core/core.module.js';

@Module({
    imports: [CoreModule], // CoreModule provides DhanHQWebSocketService
    providers: [MarketGateway],
    exports: [MarketGateway],
})
export class MarketWebSocketModule {}

