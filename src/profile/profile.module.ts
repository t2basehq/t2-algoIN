/**
 * Profile Module
 * Handles user profile operations
 */

import { Module } from '@nestjs/common';
import { ProfileController } from './profile.controller.js';
import { DatabaseModule } from '../database/database.module.js';
import { CoreModule } from '../core/core.module.js';

@Module({
    imports: [DatabaseModule, CoreModule],
    controllers: [ProfileController],
})
export class ProfileModule {}





