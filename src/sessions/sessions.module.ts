import { Module } from '@nestjs/common';
import { SessionsController } from './sessions.controller.js';
import { SessionsService } from './sessions.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';

@Module({
    controllers: [SessionsController],
    providers: [SessionsService, DhanSyncService],
})
export class SessionsModule { }
