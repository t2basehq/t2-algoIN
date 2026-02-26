import { Module } from '@nestjs/common';
import { StrikeSelectionController } from './strike-selection.controller.js';
import { StrikeSelectionService } from './strike-selection.service.js';

@Module({
    controllers: [StrikeSelectionController],
    providers: [StrikeSelectionService],
    exports: [StrikeSelectionService],
})
export class StrikeSelectionModule {}
