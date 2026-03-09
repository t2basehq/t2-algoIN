import { Module } from '@nestjs/common';
import { ZonesController } from './zones.controller.js';
import { ZonesService } from './zones.service.js';
import { ZoneLifecycleService } from './zone-lifecycle.service.js';
import { AutomationWebsocketModule } from '../automation/websocket/automation-websocket.module.js';

@Module({
    imports: [AutomationWebsocketModule],
    controllers: [ZonesController],
    providers: [ZonesService, ZoneLifecycleService],
    exports: [ZonesService, ZoneLifecycleService],
})
export class ZonesModule {}
