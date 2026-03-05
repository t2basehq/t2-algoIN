import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { BreakoutService } from './breakout.service.js';
import { CreateBreakoutDto } from './dto/create-breakout.dto.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EngineEvents } from '../sessions/session.events.js';

@Controller('api/v1/engine')
export class BreakoutController {
  constructor(
      private readonly breakoutService: BreakoutService,
      private readonly eventEmitter: EventEmitter2
  ) {}

  @Post('breakout')
  @HttpCode(HttpStatus.OK)
  async handleBreakout(@Body() createBreakoutDto: CreateBreakoutDto) {
    this.eventEmitter.emit(EngineEvents.BREAKOUT_DETECTED, createBreakoutDto);
    return { success: true, message: 'Breakout event acknowledged and forwarded to execution engine.' };
  }
}
