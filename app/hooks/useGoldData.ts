'use client';

import { useState, useEffect, useCallback } from 'react';

const API_BASE = '/api/v1/market';

interface GoldData {
    price: number;
    volume: number;
    dayOpen: number;
    dayHigh: number;
    dayLow: number;
    dayClose: number;
    lastTradeTime: number;
    timestamp: string;
    exchangeSegment: string;
    securityId: number;
    instrument: {
        name: string;
        exchangeSegment: string;
        securityId: number;
    };
}

interface GoldStatus {
    isSubscribed: boolean;
    isConnected: boolean;
    hasData: boolean;
    lastUpdate: string | null;
    instrument?: {
        exchangeSegment: string;
        securityId: number;
        name?: string;
    };
}

interface GoldApiResponse {
    success: boolean;
    data: GoldData | null;
    status: GoldStatus;
    timestamp: string;
}

const UPDATE_INTERVAL = 2000; // Update every 2 seconds for real-time feel

export function useGoldData() {
    const [goldData, setGoldData] = useState<GoldData | null>(null);
    const [status, setStatus] = useState<GoldStatus>({
        isSubscribed: false,
        isConnected: false,
        hasData: false,
        lastUpdate: null,
    });
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchGoldData = useCallback(async () => {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout

            const response = await fetch(`${API_BASE}/data`, {
                signal: controller.signal,
                headers: {
                    'Cache-Control': 'no-cache',
                },
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const apiResponse = (await response.json()) as GoldApiResponse;

            if (apiResponse.success) {
                setGoldData(apiResponse.data);
                setStatus(apiResponse.status);
                setError(null);
            } else {
                throw new Error('Invalid response format');
            }
        } catch (error: any) {
            if (error.name !== 'AbortError') {
                setError(error.message || 'Failed to fetch Gold data');
                // Don't clear existing data on error, just log it
                console.error('Error fetching Gold data:', error);
            }
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        // Initial fetch
        fetchGoldData();

        // Set up polling interval for real-time updates
        const interval = setInterval(fetchGoldData, UPDATE_INTERVAL);

        // Handle visibility change - refresh when tab becomes visible
        const handleVisibilityChange = () => {
            if (!document.hidden) {
                fetchGoldData();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            clearInterval(interval);
            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange,
            );
        };
    }, [fetchGoldData]);

    // Format price with Indian number formatting
    const formatPrice = (price: number | null | undefined): string => {
        if (price === null || price === undefined) {
            return '--';
        }
        return new Intl.NumberFormat('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(price);
    };

    // Calculate price change and percentage
    const getPriceChange = () => {
        if (!goldData || !goldData.dayOpen) {
            return { change: 0, changePercent: 0, isPositive: true };
        }

        const change = goldData.price - goldData.dayOpen;
        const changePercent = (change / goldData.dayOpen) * 100;

        return {
            change,
            changePercent,
            isPositive: change >= 0,
        };
    };

    const priceChange = getPriceChange();

    return {
        price: goldData?.price ?? null,
        formattedPrice: formatPrice(goldData?.price),
        volume: goldData?.volume ?? null,
        dayOpen: goldData?.dayOpen ?? null,
        dayHigh: goldData?.dayHigh ?? null,
        dayLow: goldData?.dayLow ?? null,
        dayClose: goldData?.dayClose ?? null,
        instrumentName:
            goldData?.instrument?.name || status.instrument?.name || 'Gold',
        status,
        isLoading,
        error,
        priceChange,
        hasData: status.hasData,
        isConnected: status.isConnected,
        isSubscribed: status.isSubscribed,
    };
}
