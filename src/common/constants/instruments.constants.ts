/**
 * Instrument Constants
 * Contains predefined instrument configurations for DhanHQ
 */

import { InstrumentDto } from '../dto/dhanhq.dto.js';

/**
 * PRIMARY INSTRUMENT CONFIGURATION
 *
 * NOTE: For frontend, use app/config/instrument.config.ts instead
 * This is kept for backend compatibility
 *
 * To find the correct SecurityId:
 * 1. Use DhanHQ API: POST /api/v1/market/instruments/{exchangeSegment}
 *    Body: { "symbolname": "YOUR_SYMBOL" }
 * 2. Or use DhanHQ API: GET https://api.dhan.co/v2/instrument/{exchangeSegment}
 * 3. Search for your instrument and get the SecurityId
 */
export const PRIMARY_INSTRUMENT = {
    ExchangeSegment: 'IDX_I',
    SecurityId: 13, // ⚠️ UPDATE THIS: Get from DhanHQ instrument list API
    name: 'NIFTY',
    symbol: 'NIFTY',
} as InstrumentDto & { name: string; symbol: string };

/**
 * Predefined instruments (for multiple instruments support)
 * Note: SecurityId needs to be obtained from DhanHQ instrument list
 * You can find it at: https://dhanhq.co/docs/v2/instruments/
 *
 * See CRUDEOIL_SETUP.md for detailed instructions on finding SecurityId
 */
export const INSTRUMENTS = {
    /**
     * Primary/Default Instrument (uses PRIMARY_INSTRUMENT above)
     */
    PRIMARY: PRIMARY_INSTRUMENT,

    /**
     * Crude Oil (MCX Commodities) - Example
     */
    CRUDEOIL: {
        ExchangeSegment: 'MCX_COM',
        SecurityId: 0, // ⚠️ UPDATE THIS: Get from DhanHQ instrument list API
        name: 'Crude Oil',
        symbol: 'CRUDEOIL',
    } as InstrumentDto & { name: string; symbol: string },

    /**
     * Nifty 50 Index - Example
     */
    NIFTY: {
        ExchangeSegment: 'NSE_IND',
        SecurityId: 0, // TODO: Update with actual SecurityId
        name: 'Nifty 50',
        symbol: 'NIFTY',
    } as InstrumentDto & { name: string; symbol: string },
} as const;

/**
 * Get instrument by symbol
 * First checks PRIMARY_INSTRUMENT, then searches INSTRUMENTS
 */
export function getInstrument(symbol: string): InstrumentDto | null {
    const upperSymbol = symbol.toUpperCase();

    // First check if it matches the primary instrument
    if (PRIMARY_INSTRUMENT.symbol.toUpperCase() === upperSymbol) {
        console.log(
            `🔍 [getInstrument] Found PRIMARY_INSTRUMENT: ${PRIMARY_INSTRUMENT.symbol} (${PRIMARY_INSTRUMENT.ExchangeSegment}:${PRIMARY_INSTRUMENT.SecurityId})`,
        );
        return {
            ExchangeSegment: PRIMARY_INSTRUMENT.ExchangeSegment,
            SecurityId: PRIMARY_INSTRUMENT.SecurityId,
        };
    }

    // Then search in all instruments
    const instrument = Object.values(INSTRUMENTS).find(
        (inst) => inst.symbol.toUpperCase() === upperSymbol,
    );

    if (instrument) {
        console.log(
            `🔍 [getInstrument] Found in INSTRUMENTS: ${instrument.symbol} (${instrument.ExchangeSegment}:${instrument.SecurityId})`,
        );
        return {
            ExchangeSegment: instrument.ExchangeSegment,
            SecurityId: instrument.SecurityId,
        };
    }

    console.warn(
        `⚠️ [getInstrument] Instrument not found for symbol: ${symbol}`,
    );
    return null;
}

/**
 * Get primary instrument (for default/header display)
 */
export function getPrimaryInstrument(): InstrumentDto & {
    name: string;
    symbol: string;
} {
    return PRIMARY_INSTRUMENT;
}
