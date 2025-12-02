/**
 * DhanHQ WebSocket DTOs
 * Data Transfer Objects for DhanHQ WebSocket API communication
 */

import { ApiProperty } from '@nestjs/swagger';

/**
 * Feed Request Codes Enum
 * Reference: https://dhanhq.co/docs/v2/live-market-feed/
 */
export enum FeedRequestCode {
    CONNECT_FEED = 11,
    DISCONNECT_FEED = 12,
    SUBSCRIBE_TICKER = 15,
    UNSUBSCRIBE_TICKER = 16,
    SUBSCRIBE_QUOTE = 17,
    UNSUBSCRIBE_QUOTE = 18,
    SUBSCRIBE_FULL = 21,
    UNSUBSCRIBE_FULL = 22,
    SUBSCRIBE_MARKET_DEPTH = 23,
    UNSUBSCRIBE_MARKET_DEPTH = 24,
}

/**
 * Feed Response Codes Enum
 */
export enum FeedResponseCode {
    TICKER = 2,
    QUOTE = 4,
    OI_DATA = 5,
    PREV_CLOSE = 6,
    FULL = 8,
    DISCONNECT = 50,
}

/**
 * Instrument DTO for subscription requests
 */
export class InstrumentDto {
    @ApiProperty({
        description: 'Exchange segment (e.g., NSE_EQ, NSE_FNO, BSE_EQ, etc.)',
        example: 'NSE_EQ',
    })
    ExchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    SecurityId: number;
}

/**
 * Subscribe Request DTO
 */
export class SubscribeRequestDto {
    @ApiProperty({
        description: 'Request code: 15=Ticker, 17=Quote, 21=Full, 23=Market Depth',
        example: 17,
        enum: FeedRequestCode,
    })
    RequestCode: number;

    @ApiProperty({
        description: 'Number of instruments in the list',
        example: 1,
    })
    InstrumentCount: number;

    @ApiProperty({
        description: 'Array of instruments to subscribe',
        type: [InstrumentDto],
    })
    InstrumentList: InstrumentDto[];
}

/**
 * Disconnect Request DTO
 */
export class DisconnectRequestDto {
    @ApiProperty({
        description: 'Request code for disconnect (12)',
        example: FeedRequestCode.DISCONNECT_FEED,
        enum: FeedRequestCode,
    })
    RequestCode: number;
}

/**
 * Market Depth Level DTO
 */
export class MarketDepthLevelDto {
    @ApiProperty({ description: 'Bid quantity', example: 100 })
    bidQuantity: number;

    @ApiProperty({ description: 'Ask quantity', example: 150 })
    askQuantity: number;

    @ApiProperty({ description: 'Number of bid orders', example: 5 })
    bidOrders: number;

    @ApiProperty({ description: 'Number of ask orders', example: 7 })
    askOrders: number;

    @ApiProperty({ description: 'Bid price', example: 2500.5 })
    bidPrice: number;

    @ApiProperty({ description: 'Ask price', example: 2501.0 })
    askPrice: number;
}

/**
 * Ticker Packet DTO (Response Code: 2)
 */
export class TickerPacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.TICKER,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Exchange segment',
        example: 'NSE_EQ',
    })
    exchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    securityId: number;

    @ApiProperty({
        description: 'Last traded price',
        example: 2500.5,
    })
    lastTradedPrice: number;

    @ApiProperty({
        description: 'Last trade time (Unix timestamp)',
        example: 1699000000,
    })
    lastTradeTime: number;
}

/**
 * Quote Packet DTO (Response Code: 4)
 */
export class QuotePacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.QUOTE,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Exchange segment',
        example: 'NSE_EQ',
    })
    exchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    securityId: number;

    @ApiProperty({
        description: 'Last traded price',
        example: 2500.5,
    })
    lastTradedPrice: number;

    @ApiProperty({
        description: 'Last traded quantity',
        example: 100,
    })
    lastTradedQuantity: number;

    @ApiProperty({
        description: 'Last trade time (Unix timestamp)',
        example: 1699000000,
    })
    lastTradeTime: number;

    @ApiProperty({
        description: 'Average trade price',
        example: 2500.25,
    })
    averageTradePrice: number;

    @ApiProperty({
        description: 'Volume',
        example: 1000000,
    })
    volume: number;

    @ApiProperty({
        description: 'Total sell quantity',
        example: 50000,
    })
    totalSellQuantity: number;

    @ApiProperty({
        description: 'Total buy quantity',
        example: 50000,
    })
    totalBuyQuantity: number;

    @ApiProperty({
        description: 'Day open price',
        example: 2490.0,
    })
    dayOpen: number;

    @ApiProperty({
        description: 'Day close price',
        example: 2500.5,
    })
    dayClose: number;

    @ApiProperty({
        description: 'Day high price',
        example: 2510.0,
    })
    dayHigh: number;

    @ApiProperty({
        description: 'Day low price',
        example: 2485.0,
    })
    dayLow: number;
}

/**
 * Full Packet DTO with Market Depth (Response Code: 8)
 */
export class FullPacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.FULL,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Exchange segment',
        example: 'NSE_EQ',
    })
    exchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    securityId: number;

    @ApiProperty({
        description: 'Last traded price',
        example: 2500.5,
    })
    lastTradedPrice: number;

    @ApiProperty({
        description: 'Last traded quantity',
        example: 100,
    })
    lastTradedQuantity: number;

    @ApiProperty({
        description: 'Last trade time (Unix timestamp)',
        example: 1699000000,
    })
    lastTradeTime: number;

    @ApiProperty({
        description: 'Average trade price',
        example: 2500.25,
    })
    averageTradePrice: number;

    @ApiProperty({
        description: 'Volume',
        example: 1000000,
    })
    volume: number;

    @ApiProperty({
        description: 'Total sell quantity',
        example: 50000,
    })
    totalSellQuantity: number;

    @ApiProperty({
        description: 'Total buy quantity',
        example: 50000,
    })
    totalBuyQuantity: number;

    @ApiProperty({
        description: 'Open interest',
        example: 100000,
    })
    openInterest: number;

    @ApiProperty({
        description: 'Highest open interest',
        example: 120000,
    })
    highestOI: number;

    @ApiProperty({
        description: 'Lowest open interest',
        example: 80000,
    })
    lowestOI: number;

    @ApiProperty({
        description: 'Day open price',
        example: 2490.0,
    })
    dayOpen: number;

    @ApiProperty({
        description: 'Day close price',
        example: 2500.5,
    })
    dayClose: number;

    @ApiProperty({
        description: 'Day high price',
        example: 2510.0,
    })
    dayHigh: number;

    @ApiProperty({
        description: 'Day low price',
        example: 2485.0,
    })
    dayLow: number;

    @ApiProperty({
        description: 'Market depth levels (5 levels)',
        type: [MarketDepthLevelDto],
    })
    marketDepth: MarketDepthLevelDto[];
}

/**
 * Previous Close Packet DTO (Response Code: 6)
 */
export class PrevClosePacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.PREV_CLOSE,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Exchange segment',
        example: 'NSE_EQ',
    })
    exchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    securityId: number;

    @ApiProperty({
        description: 'Previous close price',
        example: 2495.0,
    })
    prevClose: number;

    @ApiProperty({
        description: 'Previous open interest',
        example: 95000,
    })
    prevOI: number;
}

/**
 * OI Data Packet DTO (Response Code: 5)
 */
export class OIDataPacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.OI_DATA,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Exchange segment',
        example: 'NSE_EQ',
    })
    exchangeSegment: string;

    @ApiProperty({
        description: 'Security ID',
        example: 11536,
    })
    securityId: number;

    @ApiProperty({
        description: 'Open interest',
        example: 100000,
    })
    openInterest: number;
}

/**
 * Disconnect Packet DTO (Response Code: 50)
 */
export class DisconnectPacketDto {
    @ApiProperty({
        description: 'Response code',
        enum: FeedResponseCode,
        example: FeedResponseCode.DISCONNECT,
    })
    responseCode: FeedResponseCode;

    @ApiProperty({
        description: 'Disconnect code',
        example: 0,
    })
    disconnectCode: number;
}

