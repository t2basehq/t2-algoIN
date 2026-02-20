import { Controller, Post, Body, Logger, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { IsString, IsArray, IsNumber, IsOptional, IsNotEmpty } from 'class-validator';
import { MockPriceService } from './mock-price.service.js';

export class StartMockTestDto {
    @IsString()
    @IsNotEmpty()
    symbol_id: string;

    @IsArray()
    @IsNumber({}, { each: true })
    scenario: number[];

    @IsNumber()
    @IsOptional()
    intervalMs?: number;
}

@ApiTags('Mock Price')
@Controller('api/v1/mock-price')
export class MockPriceController {
    private readonly logger = new Logger(MockPriceController.name);

    constructor(private readonly mockPriceService: MockPriceService) {}

    @Post('start-test')
    @ApiOperation({ summary: 'Start a controlled mock price scenario for a specific database symbol_id' })
    startTest(@Body() body: StartMockTestDto) {
        this.logger.log(`Received start-test call for symbol_id: ${body.symbol_id}`);
        
        if (!body.scenario || body.scenario.length === 0) {
            throw new BadRequestException('Scenario array cannot be empty');
        }

        this.mockPriceService.start(
            body.symbol_id,
            body.scenario,
            body.intervalMs || 1000
        );

        return {
            success: true,
            message: `Started mock price stream for ${body.symbol_id} with ${body.scenario.length} ticks`,
        };
    }
}
