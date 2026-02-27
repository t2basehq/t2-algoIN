import { Module } from '@nestjs/common';
import { SlCalculationService } from './sl-calculation.service.js';
import { SupabaseService } from '../services/supabase.service.js';

@Module({
  providers: [SlCalculationService, SupabaseService],
  exports: [SlCalculationService],
})
export class SlModule {}
