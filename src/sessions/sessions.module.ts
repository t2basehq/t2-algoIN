import { Module } from '@nestjs/common';
import { SessionsController } from './sessions.controller.js';
import { SessionsService } from './sessions.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';
import { SessionEngineListener } from './session.engine.listener.js';
import { ZoneCalculationService } from '../services/zone-calculation.service.js';
import { StrikeSelectionModule } from '../strike-selection/strike-selection.module.js';
import { PremiumModule } from '../premium/premium.module.js';
import { SlModule } from '../sl/sl.module.js';

@Module({
    imports: [StrikeSelectionModule, PremiumModule, SlModule],
    controllers: [SessionsController],
    providers: [SessionsService, DhanSyncService, SessionEngineListener, ZoneCalculationService],
})
export class SessionsModule { }
