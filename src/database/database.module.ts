/**
 * Database Module - Supabase integration
 */

import { Module, Global } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { DatabaseController } from './database.controller.js';

@Global()
@Module({
  controllers: [DatabaseController],
  providers: [SupabaseService],
  exports: [SupabaseService],
})
export class DatabaseModule {}

