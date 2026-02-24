import { Controller, Post, Get, Param, Logger, InternalServerErrorException } from '@nestjs/common';
import { AutomationService } from './automation.service.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

@Controller('api/v1/automation')
export class AutomationController {
    private readonly logger = new Logger(AutomationController.name);

    constructor(private readonly automationService: AutomationService) {}

    @Get('engine/:engineType/status')
    @SkipCache()
    getEngineStatus(@Param('engineType') engineType: string) {
        try {
            const isActive = this.automationService.isEngineActive(engineType);
            return {
                success: true,
                data: {
                    engine: engineType,
                    isActive
                }
            };
        } catch (error) {
            this.logger.error(`Failed to get status for engine ${engineType}:`, error);
            throw new InternalServerErrorException('Failed to get engine status');
        }
    }

    @Post('engine/:engineType/start')
    async startEngine(@Param('engineType') engineType: string) {
        try {
            this.logger.log(`Received request to START ${engineType} Engine`);
            await this.automationService.startEngine(engineType);
            return {
                success: true,
                message: `${engineType} Engine started successfully`
            };
        } catch (error) {
            this.logger.error(`Failed to start engine ${engineType}:`, error);
            throw new InternalServerErrorException('Failed to start engine');
        }
    }

    @Post('engine/:engineType/stop')
    async stopEngine(@Param('engineType') engineType: string) {
        try {
            this.logger.log(`Received request to STOP ${engineType} Engine`);
            await this.automationService.stopEngine(engineType);
            return {
                success: true,
                message: `${engineType} Engine stopped successfully`
            };
        } catch (error) {
            this.logger.error(`Failed to stop engine ${engineType}:`, error);
            throw new InternalServerErrorException('Failed to stop engine');
        }
    }
}
