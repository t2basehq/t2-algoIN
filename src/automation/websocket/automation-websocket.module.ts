import { Module } from '@nestjs/common';
import { AutomationLifecycleGateway } from './automation-lifecycle.gateway.js';
import { LifecycleEmitterService } from './lifecycle-emitter.service.js';

@Module({
    providers: [AutomationLifecycleGateway, LifecycleEmitterService],
    exports: [LifecycleEmitterService]
})
export class AutomationWebsocketModule {}
