import { Module } from '@nestjs/common';
import { SlService } from './sl.service.js';
import { SupabaseService } from '../services/supabase.service.js';

@Module({
  providers: [SlService, SupabaseService],
  exports: [SlService],
})
export class SlModule {}
