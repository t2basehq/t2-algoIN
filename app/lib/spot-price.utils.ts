/**
 * Utility functions for spot price mapping
 */

/**
 * Map exchange segment to spot security ID
 * @param exchangeSegment - The exchange segment from the order
 * @returns The spot security ID, or null if unsupported
 */
export function getSpotSecurityId(exchangeSegment: string | undefined): number | null {
    if (!exchangeSegment) {
        return null;
    }

    // Normalize exchange segment
    const normalized = exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM' 
        ? 'MCX_COM' 
        : exchangeSegment;

    // Map to spot security IDs
    switch (normalized) {
        case 'NSE_FNO':
            return 13; // NIFTY spot
        case 'MCX_COM':
            return 462523; // MCX spot
        default:
            return null; // Unsupported
    }
}

/**
 * Get exchange segment for spot price subscription
 * @param exchangeSegment - The exchange segment from the order
 * @returns The normalized exchange segment for spot subscription
 */
export function getSpotExchangeSegment(exchangeSegment: string | undefined): string | null {
    if (!exchangeSegment) {
        return null;
    }

    // Normalize exchange segment
    if (exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM') {
        return 'MCX_COM';
    }

    return exchangeSegment;
}

/**
 * Check if exchange segment is supported for spot prices
 * @param exchangeSegment - The exchange segment from the order
 * @returns true if supported, false otherwise
 */
export function isSpotPriceSupported(exchangeSegment: string | undefined): boolean {
    return getSpotSecurityId(exchangeSegment) !== null;
}

/**
 * Get spot instrument key for market data lookup
 * @param exchangeSegment - The exchange segment from the order
 * @returns The instrument key (exchangeSegment:securityId) or null
 */
export function getSpotInstrumentKey(exchangeSegment: string | undefined): string | null {
    const spotSegment = getSpotExchangeSegment(exchangeSegment);
    const spotSecurityId = getSpotSecurityId(exchangeSegment);

    if (!spotSegment || spotSecurityId === null) {
        return null;
    }

    return `${spotSegment}:${spotSecurityId}`;
}





