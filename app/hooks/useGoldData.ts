'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractAndDispatchNotification } from '../lib/api-utils';
import { waitForBackendReady } from '../utils/backendReady';
import { apiFetch } from '../lib/apiClient';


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

            const response = await apiFetch(`${API_BASE}/data`, {
                signal: controller.signal,
                headers: {
                    'Cache-Control': 'no-cache',
                },
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                // Try to extract notification from error response
                try {
                    const errorText = await response.text();
                    const errorData = JSON.parse(errorText);
                    extractAndDispatchNotification(errorData, 'gold-data-api');
                } catch {
                    // Ignore parsing errors
                }
                throw new Error(`HTTP ${response.status}`);
            }

            const apiResponse = (await response.json()) as GoldApiResponse & {
                notification?: any;
            };

            // Check for notification in successful response
            extractAndDispatchNotification(apiResponse, 'gold-data-api');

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
            }
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        let interval: NodeJS.Timeout;
        let isActive = true;

        const startPolling = async () => {
            const isReady = await waitForBackendReady();
            if (!isActive) return;

            if (isReady) {
                // Initial fetch
                fetchGoldData();

                // Set up polling interval for real-time updates
                interval = setInterval(fetchGoldData, UPDATE_INTERVAL);
            }
        };

        startPolling();

        // Handle visibility change - refresh when tab becomes visible
        const handleVisibilityChange = () => {
            if (!document.hidden && isActive) {
                fetchGoldData();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            isActive = false;
            if (interval) clearInterval(interval);
            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange,
            );
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // fetchGoldData is stable (no dependencies), so we can omit it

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
