'use client';

import { useMemo } from 'react';
import { MarketData } from './useDhanMarketData';
import { MarketDataMap } from './useMarketDataForOrders';
import { getSpotInstrumentKey, isSpotPriceSupported } from '../lib/spot-price.utils';

/**
 * Hook options
 */
export interface UseSpotPriceOptions {
    exchangeSegment: string | undefined;
    marketDataMap: MarketDataMap;
    isConnected: boolean;
}

/**
 * Hook return type
 */
export interface UseSpotPriceReturn {
    spotPrice: number | null;
    spotData: MarketData | null;
    isLoading: boolean;
    isSupported: boolean;
    isConnected: boolean;
}

/**
 * Custom hook to get spot price for an exchange segment
 * Uses the global market data store (marketDataMap) from useMarketDataForOrders
 * 
 * @example
 * ```tsx
 * const { spotPrice, isLoading, isSupported } = useSpotPrice({
 *   exchangeSegment: order.exchangeSegment,
 *   marketDataMap: marketDataMap,
 *   isConnected: isMarketDataConnected,
 * });
 * ```
 */
export function useSpotPrice({
    exchangeSegment,
    marketDataMap,
    isConnected,
}: UseSpotPriceOptions): UseSpotPriceReturn {
    const isSupported = isSpotPriceSupported(exchangeSegment);
    const spotInstrumentKey = useMemo(
        () => getSpotInstrumentKey(exchangeSegment),
        [exchangeSegment],
    );

    // Get all keys from map to track changes - this ensures React detects Map updates
    const mapKeys = useMemo(() => Array.from(marketDataMap.keys()), [marketDataMap]);

    const spotData = useMemo(() => {
        if (!spotInstrumentKey) {
            return null;
        }
        return marketDataMap.get(spotInstrumentKey) || null;
    }, [marketDataMap, spotInstrumentKey, mapKeys]);

    const spotPrice = useMemo(() => {
        if (!spotData?.data) {
            return null;
        }
        // Handle both undefined and null, but allow 0 as valid price
        const price = spotData.data.lastTradedPrice;
        if (price === undefined || price === null) {
            return null;
        }
        return price;
    }, [spotData?.data?.lastTradedPrice]);

    const isLoading = useMemo(() => {
        if (!isSupported) {
            return false;
        }
        // Loading if connected but no data yet
        return isConnected && spotPrice === null;
    }, [isSupported, isConnected, spotPrice]);

    return {
        spotPrice,
        spotData,
        isLoading,
        isSupported,
        isConnected,
    };
}

