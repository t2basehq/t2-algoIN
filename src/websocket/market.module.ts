/**
 * Market WebSocket Module
 */

import { Module, forwardRef } from '@nestjs/common';
import { MarketGateway } from './market.gateway.js';
import { CoreModule } from '../core/core.module.js';

@Module({
    imports: [forwardRef(() => CoreModule)], // CoreModule provides DhanHQWebSocketService
    providers: [MarketGateway],
    exports: [MarketGateway],
})
export class MarketWebSocketModule {}
