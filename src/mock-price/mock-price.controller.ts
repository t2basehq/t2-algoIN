import { Controller, Post, Body, Logger, BadRequestException, Sse, MessageEvent, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { IsString, IsArray, IsNumber, IsOptional, IsNotEmpty } from 'class-validator';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Observable, fromEvent } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { MockPriceService } from './mock-price.service.js';

export class StartMockTestDto {
    @IsString()
    @IsNotEmpty()
    symbol_id: string;

    @IsString()
    @IsOptional()
    strategy_id?: string;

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

    constructor(
        private readonly mockPriceService: MockPriceService,
        private readonly eventEmitter: EventEmitter2
    ) {}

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

    @Post('reset-test')
    @ApiOperation({ summary: 'Clear DB events and reset strategy to ZONE_FORMED for the given symbol to allow replaying a mock test' })
    resetTest(@Body() body: { symbol_id: string, strategy_id?: string }) {
        this.logger.log(`Received reset-test call for symbol_id: ${body.symbol_id} ${body.strategy_id ? 'with strategy_id' : ''}`);
        
        this.eventEmitter.emit('mock.reset', {
            symbolId: body.symbol_id,
            strategyId: body.strategy_id
        });

        return {
            success: true,
            message: `Fired mock reset hook for ${body.symbol_id}`,
        };
    }

    @Sse('stream/:symbolId')
    @ApiOperation({ summary: 'Stream mock price ticks and events for a symbol via SSE' })
    streamPrices(@Param('symbolId') symbolId: string): Observable<MessageEvent> {
        // Create an observable for multiple events (ticks and breakouts)
        const ticks$ = fromEvent(this.eventEmitter, 'price.tick').pipe(
            filter((event: any) => event.symbolId === symbolId),
            map((tick: any) => ({
                data: {
                    type: 'price.tick',
                    price: tick.price,
                    timestamp: tick.timestamp
                }
            } as MessageEvent))
        );

        const breakouts$ = fromEvent(this.eventEmitter, 'breakout.detected').pipe(
            filter((event: any) => event.symbolId === symbolId),
            map((event: any) => ({
                data: {
                    type: 'breakout.detected',
                    price: event.price,
                    message: event.message,
                    timestamp: event.timestamp
                }
            } as MessageEvent))
        );

        // Merge both streams together
        return new Observable<MessageEvent>(subscriber => {
            const subscription1 = ticks$.subscribe(subscriber);
            const subscription2 = breakouts$.subscribe(subscriber);
            
            return () => {
                subscription1.unsubscribe();
                subscription2.unsubscribe();
            };
        });
    }
}
