import { Module } from '@nestjs/common';
import { MockPriceService } from './mock-price.service.js';
import { MockPriceController } from './mock-price.controller.js';

@Module({
    controllers: [MockPriceController],
    providers: [MockPriceService],
    exports: [MockPriceService]
})
export class MockPriceModule {}
