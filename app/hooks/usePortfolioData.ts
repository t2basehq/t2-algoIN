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
                return null;
            }

            // Don't fetch if killswitch is active
            if (isKilled) {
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

                try {
                    const fetchOptions: RequestInit = {
                        signal: controller.signal,
                        headers: {
                            'Cache-Control': 'no-cache',
                            'Content-Type': 'application/json',
                        },
                        method: 'GET',
                    };

                    const response = await fetch(url, fetchOptions);
                    clearTimeout(timeoutId);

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
                    setError(errorMessage);
                    setIsLoading(false);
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
            return;
        }

        // Initial load
        fetchPortfolio(true).catch(() => {
            // Silently handle errors - error state is already set in fetchPortfolio
        });

        // Set up interval
        const interval = setInterval(() => {
            if (!isKilled) {
                fetchPortfolio(false).catch(() => {
                    // Silently handle errors
                });
            }
        }, UPDATE_INTERVAL);

        // Handle visibility change
        const handleVisibilityChange = () => {
            if (!document.hidden && !isKilled) {
                fetchPortfolio(false).catch(() => {
                    // Silently handle errors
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
    }, [isMounted, isKilled]);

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
