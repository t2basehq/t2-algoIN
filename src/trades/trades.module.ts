import { Module, Global } from '@nestjs/common';
import { TradeMonitorService } from './trade-monitor.service.js';
import { TradeExitService } from './trade-exit.service.js';
import { MockExecutionService } from './execution/mock-execution.service.js';
import { BrokerExecutionService } from './execution/broker-execution.service.js';
import { TradeBootstrapService } from './trade-bootstrap.service.js';
import { TradeCreatedListener } from './trade-created.listener.js';
import { ZonesModule } from '../zones/zones.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Global()
@Module({
    imports: [ZonesModule, NotificationsModule],
    providers: [
        TradeMonitorService,
        TradeExitService,
        MockExecutionService,
        BrokerExecutionService,
        TradeBootstrapService,
        TradeCreatedListener
    ],
    exports: [TradeMonitorService, TradeExitService]
})
export class TradesModule {}
