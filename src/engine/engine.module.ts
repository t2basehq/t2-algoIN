import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { BreakoutController } from './breakout.controller.js';
import { BreakoutService } from './breakout.service.js';

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [BreakoutController],
  providers: [BreakoutService],
})
export class EngineModule {}
