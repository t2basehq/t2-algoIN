import { Module } from '@nestjs/common';
import { AutomationService } from './automation.service.js';
import { AutomationController } from './automation.controller.js';
import { PriceFeedService, PRICE_PROVIDER } from '../price/price-feed.service.js';
import { MockPriceProvider } from '../price/mock-price.provider.js';
import { DhanPriceProvider } from '../price/dhan-price.provider.js';
import { DatabaseModule } from '../database/database.module.js';
import { ZonesModule } from '../zones/zones.module.js';
import { AutomationWebsocketModule } from './websocket/automation-websocket.module.js';

@Module({
    imports: [DatabaseModule, ZonesModule, AutomationWebsocketModule],
    controllers: [AutomationController],
    providers: [
        MockPriceProvider,
        DhanPriceProvider,
        {
            provide: PRICE_PROVIDER,
            useFactory: (mock: MockPriceProvider, dhan: DhanPriceProvider) => {
                return process.env.PRICE_MODE === 'LIVE' ? dhan : mock;
            },
            inject: [MockPriceProvider, DhanPriceProvider],
        },
        PriceFeedService,
        AutomationService
    ],
    exports: [AutomationService]
})
export class AutomationModule {}
