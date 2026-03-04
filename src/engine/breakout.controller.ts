import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { BreakoutService } from './breakout.service.js';
import { CreateBreakoutDto } from './dto/create-breakout.dto.js';

@Controller('api/v1/engine')
export class BreakoutController {
  constructor(private readonly breakoutService: BreakoutService) {}

  @Post('breakout')
  @HttpCode(HttpStatus.OK)
  async handleBreakout(@Body() createBreakoutDto: CreateBreakoutDto) {
    return this.breakoutService.handleBreakout(createBreakoutDto);
  }
}
