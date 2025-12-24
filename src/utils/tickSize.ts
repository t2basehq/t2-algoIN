/**
 * Tick Size Utility
 * Centralized tick size management for exchange price rounding
 */

export const TICK_SIZES: Record<string, number> = {
    NSE_FNO: 0.05,
    NSE_EQ: 0.05,
    MCX: 0.05,
    // Add more exchanges as needed
};

/**
 * Get tick size for an exchange segment
 * @param exchangeSegment Exchange segment (e.g., 'NSE_FNO', 'NSE_EQ')
 * @returns Tick size, defaults to 0.05 if not found
 */
export function getTickSize(exchangeSegment: string): number {
    return TICK_SIZES[exchangeSegment] || 0.05;
}

/**
 * Round price to nearest tick size
 * @param price Raw price to round
 * @param exchangeSegment Exchange segment (e.g., 'NSE_FNO', 'NSE_EQ')
 * @returns Price rounded to tick size
 */
export function roundToTick(price: number, exchangeSegment: string): number {
    const tick = getTickSize(exchangeSegment);
    return Math.round(price / tick) * tick;
}

/**
 * Round price down to nearest tick size (floor)
 * @param price Raw price to round down
 * @param exchangeSegment Exchange segment
 * @returns Price rounded down to tick size
 */
export function roundDownToTick(
    price: number,
    exchangeSegment: string,
): number {
    const tick = getTickSize(exchangeSegment);
    return Math.floor(price / tick) * tick;
}

/**
 * Round price up to nearest tick size (ceiling)
 * @param price Raw price to round up
 * @param exchangeSegment Exchange segment
 * @returns Price rounded up to tick size
 */
export function roundUpToTick(price: number, exchangeSegment: string): number {
    const tick = getTickSize(exchangeSegment);
    return Math.ceil(price / tick) * tick;
}
