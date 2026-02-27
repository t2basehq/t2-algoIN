import { Candle as DatabaseCandle } from './database.types.js';

/**
 * Maps the Database Types Candle to an explicit Entity notation
 * Required for clean Separation of Concerns in external business
 * logic modules where DB models dictate DTO shapes.
 */
export type Candle = DatabaseCandle;
export type CandleEntity = DatabaseCandle;
