import { Module } from '@nestjs/common';
import { ExecutionPrecomputeController } from './execution-precompute.controller.js';
import { ExecutionPrecomputeService } from './execution-precompute.service.js';
import { DatabaseModule } from '../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ExecutionPrecomputeController],
  providers: [ExecutionPrecomputeService],
  exports: [ExecutionPrecomputeService],
})
export class ExecutionModule {}
