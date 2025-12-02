/**
 * Primary Instrument Configuration
 * 
 * NOTE: This file is now DEPRECATED. The primary instrument is managed in:
 * src/common/constants/instruments.constants.ts (PRIMARY_INSTRUMENT)
 * 
 * The frontend will fetch the primary instrument from the backend API.
 * 
 * To change the instrument, update: src/common/constants/instruments.constants.ts
 */

// Fallback config (will be overridden by API call)
export const PRIMARY_INSTRUMENT_CONFIG = {
    ExchangeSegment: 'IDX_I',
    SecurityId: 13,
    name: 'NIFTY',
    symbol: 'NIFTY',
};

