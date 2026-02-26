import { Module } from '@nestjs/common';
import { PremiumController } from './premium.controller.js';
import { PremiumService } from './premium.service.js';
import { DatabaseModule } from '../database/database.module.js'; // Adjust based on architecture
import { SlModule } from '../sl/sl.module.js';

@Module({
  imports: [DatabaseModule, SlModule],
  controllers: [PremiumController],
  providers: [PremiumService],
  exports: [PremiumService],
})
export class PremiumModule {}
