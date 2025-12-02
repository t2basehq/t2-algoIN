'use client';

import { useState, useEffect, useCallback } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';

const API_BASE = '/api';
const UPDATE_INTERVAL = 30000; // Update portfolio every 30 seconds

interface PortfolioPosition {
    // Core identification fields
    dhanClientId?: string;
    securityId: string;
    symbol: string;
    tradingsymbol?: string;
    tradingSymbol?: string;
    exchange: string;
    exchangeSegment?: string;
    productType: string;
    positionType?: string;
    // Quantity and pricing
    quantity: number;
    averagePrice: number;
    buyAvg?: number;
    costPrice?: number;
    lastPrice: number;
    ltp?: number;
    // Calculated values
    currentValue: number;
    pnl: number;
    pnlPercentage: number;
    realizedProfit?: number;
    unrealizedProfit?: number;
    // Additional fields from API
    [key: string]: any;
}

interface PortfolioData {
    totalValue: number;
    totalPnl: number;
    totalPnlPercentage: number;
    positionsCount: number;
    positions: PortfolioPosition[];
}

export function usePortfolioData() {
    const { isKilled } = useKillSwitch();
    const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isMounted, setIsMounted] = useState(false);

    // Set mounted flag only on client side to avoid hydration issues
    useEffect(() => {
        setIsMounted(true);
    }, []);

    const fetchPortfolio = useCallback(
        async (showLoading = true) => {
            // Early return if not in browser or not mounted
            if (typeof window === 'undefined' || !isMounted) {
                if (typeof window === 'undefined') {
                    console.warn(
                        '⚠️ [Portfolio] fetchPortfolio called in SSR context, skipping',
                    );
                }
                return null;
            }

            // Don't fetch if killswitch is active
            if (isKilled) {
                console.log('[Portfolio] 🔴 Killswitch is active, skipping portfolio fetch');
                return null;
            }

            try {
                if (showLoading) {
                    setIsLoading(true);
                }
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

                // Use the correct positions API endpoint
                const url = `${API_BASE}/v1/portfolio/positions`;
                const fullUrl = window.location.origin + url;

                console.log(
                    '📊 [Portfolio] ========================================',
                );
                console.log('📊 [Portfolio] Starting API call...');
                console.log('📊 [Portfolio] Relative URL:', url);
                console.log('📊 [Portfolio] Full URL:', fullUrl);
                console.log('📊 [Portfolio] API_BASE:', API_BASE);
                console.log(
                    '📊 [Portfolio] Current origin:',
                    window.location.origin,
                );
                console.log(
                    '📊 [Portfolio] ========================================',
                );

                try {
                    const fetchOptions: RequestInit = {
                        signal: controller.signal,
                        headers: {
                            'Cache-Control': 'no-cache',
                            'Content-Type': 'application/json',
                        },
                        method: 'GET',
                    };

                    console.log('📊 [Portfolio] Fetch options:', {
                        method: fetchOptions.method,
                        headers: fetchOptions.headers,
                        hasSignal: !!fetchOptions.signal,
                    });
                    console.log('📊 [Portfolio] Making fetch request NOW...');
                    console.trace('📊 [Portfolio] Call stack:');

                    const fetchPromise = fetch(url, fetchOptions);
                    console.log(
                        '📊 [Portfolio] Fetch promise created, awaiting response...',
                    );

                    const response = await fetchPromise;

                    console.log(
                        '📊 [Portfolio] ✅ Fetch completed, response received',
                    );

                    clearTimeout(timeoutId);

                    console.log(
                        '📊 [Portfolio] Response status:',
                        response.status,
                        response.statusText,
                    );

                    if (!response.ok) {
                        const errorText = await response.text();
                        let errorMessage = `HTTP ${response.status}`;
                        try {
                            const errorData = JSON.parse(errorText);
                            errorMessage =
                                errorData.message ||
                                errorData.error ||
                                errorMessage;
                        } catch {
                            errorMessage = errorText || errorMessage;
                        }
                        throw new Error(errorMessage);
                    }

                    // Backend returns: { success: true, data: PortfolioData, timestamp: string }
                    const responseData = (await response.json()) as {
                        success: boolean;
                        data: PortfolioData;
                        timestamp: string;
                    };

                    console.log('✅ [Portfolio] Data received:', {
                        success: responseData.success,
                        positionsCount: responseData.data?.positionsCount,
                        totalValue: responseData.data?.totalValue,
                        totalPnl: responseData.data?.totalPnl,
                        timestamp: responseData.timestamp,
                    });

                    if (!responseData.success || !responseData.data) {
                        throw new Error(
                            'Invalid response format: portfolio data missing',
                        );
                    }

                    setPortfolio(responseData.data);
                    setError(null);
                    setIsLoading(false);
                    return responseData.data;
                } catch (fetchError: any) {
                    clearTimeout(timeoutId);
                    throw fetchError;
                }
            } catch (error: any) {
                if (error.name !== 'AbortError') {
                    const errorMessage =
                        error.message || 'Failed to fetch portfolio positions';
                    console.error('❌ [Portfolio] Error:', errorMessage);
                    console.error('❌ [Portfolio] Error details:', error);
                    setError(errorMessage);
                    setIsLoading(false);
                } else {
                    console.log('⏸️ [Portfolio] Request aborted');
                }
                return null;
            }
        },
        [isMounted, isKilled],
    );

    useEffect(() => {
        // Only run on client side after mount
        if (!isMounted || typeof window === 'undefined') {
            return;
        }

        // If killswitch is active, stop all API calls
        if (isKilled) {
            console.log('[Portfolio] 🔴 Killswitch is active, stopping portfolio API calls');
            return;
        }

        // Initial load - call immediately (no delay)
        console.log(
            '🔄 [Portfolio] Hook mounted, triggering initial fetch IMMEDIATELY...',
        );
        console.log('🔄 [Portfolio] Current URL:', window.location.href);
        console.log(
            '🔄 [Portfolio] Document ready state:',
            document.readyState,
        );

        // Call immediately - don't wait
        console.log('🚀 [Portfolio] Executing initial fetch NOW...');
        fetchPortfolio(true).catch((err) => {
            console.error('❌ [Portfolio] Initial fetch failed:', err);
        });

        // Set up interval - use a stable reference
        const interval = setInterval(() => {
            if (!isKilled) {
                console.log('⏰ [Portfolio] Auto-refreshing portfolio data...');
                fetchPortfolio(false).catch((err) => {
                    console.error('❌ [Portfolio] Auto-refresh failed:', err);
                });
            }
        }, UPDATE_INTERVAL);

        // Handle visibility change
        const handleVisibilityChange = () => {
            if (!document.hidden && !isKilled) {
                console.log(
                    '👁️ [Portfolio] Tab visible, refreshing portfolio data...',
                );
                fetchPortfolio(false).catch((err) => {
                    console.error(
                        '❌ [Portfolio] Visibility refresh failed:',
                        err,
                    );
                });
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isMounted, isKilled]); // Depend on isMounted and isKilled

    const formatCurrency = (value: number): string => {
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(value);
    };

    const formatPercentage = (value: number): string => {
        const sign = value >= 0 ? '+' : '';
        return `${sign}${value.toFixed(2)}%`;
    };

    return {
        portfolio,
        isLoading,
        error,
        refetch: () => fetchPortfolio(true),
        formatCurrency,
        formatPercentage,
    };
}
