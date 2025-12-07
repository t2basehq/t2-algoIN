/**
 * Profile Module
 * Handles user profile operations
 */

import { Module } from '@nestjs/common';
import { ProfileController } from './profile.controller.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
    imports: [DatabaseModule],
    controllers: [ProfileController],
})
export class ProfileModule {}




