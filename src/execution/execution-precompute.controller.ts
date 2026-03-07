import { Controller, Post, Get, Param, Logger } from '@nestjs/common';
import { ExecutionPrecomputeService } from './execution-precompute.service.js';
import { RedisService } from '../redis/redis.service.js';

@Controller('api/v1/execution')
export class ExecutionPrecomputeController {
    private readonly logger = new Logger(ExecutionPrecomputeController.name);

    constructor(
        private readonly precomputeService: ExecutionPrecomputeService,
        private readonly redisService: RedisService
    ) {}

    /**
     * POST /api/v1/execution/precompute/:zone_group_id/:session_id
     * Trigger preparation and save plans in Redis.
     */
    @Post('precompute/:zone_group_id/:session_id')
    async precomputeExecutionPlan(
        @Param('zone_group_id') zoneGroupId: string,
        @Param('session_id') sessionId: string
    ) {
        this.logger.log(`Received request to precompute execution plan for zone_group_id: ${zoneGroupId}, session_id: ${sessionId}`);
        return await this.precomputeService.prepareExecutionPlan(zoneGroupId, sessionId);
    }

    /**
     * GET /api/v1/execution/plan/:zone_group_id
     * Fetch the plans from Redis for debugging purposes.
     */
    @Get('plan/:zone_group_id')
    async getExecutionPlan(@Param('zone_group_id') zoneGroupId: string) {
        const redisKey = `execution_plan:${zoneGroupId}`;
        const plan = await this.redisService.get(redisKey);
        
        if (!plan) {
            return {
                success: false,
                message: `No execution plan found for zone_group_id: ${zoneGroupId}`
            };
        }

        return {
            success: true,
            data: plan
        };
    }
}
