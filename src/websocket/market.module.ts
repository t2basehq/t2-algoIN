/**
 * Market WebSocket Module
 */

import { Module, forwardRef } from '@nestjs/common';
import { MarketGateway } from './market.gateway.js';
import { EngineGateway } from './engine.gateway.js';
import { CoreModule } from '../core/core.module.js';

@Module({
    imports: [forwardRef(() => CoreModule)], // CoreModule provides DhanHQWebSocketService
    providers: [MarketGateway, EngineGateway],
    exports: [MarketGateway, EngineGateway],
})
export class MarketWebSocketModule {}
