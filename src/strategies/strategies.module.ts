import { Module } from '@nestjs/common';
import { StrategiesController } from './strategies.controller.js';
import { StrategiesService } from './strategies.service.js';
import { SupabaseService } from '../services/supabase.service.js';

@Module({
  controllers: [StrategiesController],
  providers: [StrategiesService, SupabaseService],
  exports: [StrategiesService],
})
export class StrategiesModule {}
