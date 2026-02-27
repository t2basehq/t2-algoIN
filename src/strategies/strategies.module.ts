import { Module } from '@nestjs/common';
import { StrategiesController } from './strategies.controller.js';
import { AdminStrategiesController } from './admin-strategies.controller.js';
import { StrategiesService } from './strategies.service.js';
import { SupabaseService } from '../services/supabase.service.js';

@Module({
  controllers: [StrategiesController, AdminStrategiesController],
  providers: [StrategiesService, SupabaseService],
  exports: [StrategiesService],
})
export class StrategiesModule {}
