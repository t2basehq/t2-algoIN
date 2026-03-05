import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { BreakoutController } from './breakout.controller.js';
import { BreakoutService } from './breakout.service.js';
import { BreakoutEngineListener } from './breakout.engine.listener.js';

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [BreakoutController],
  providers: [BreakoutService, BreakoutEngineListener],
})
export class EngineModule {}
