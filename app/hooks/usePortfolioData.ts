'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { extractAndDispatchNotification } from '../lib/api-utils';

const API_BASE = '/api';
const UPDATE_INTERVAL = 30000; // Update portfolio every 30 seconds
const CACHE_DURATION = 15000; // Cache portfolio data for 15 seconds
const VISIBILITY_DEBOUNCE = 2000; // 2 seconds debounce for visibility changes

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
    const { session } = useAuth();
    const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isMounted, setIsMounted] = useState(false);
    
    // Cache timestamp
    const lastFetchRef = useRef<number>(0);
    const visibilityDebounceRef = useRef<NodeJS.Timeout | null>(null);
    const isInitialMountRef = useRef(true);

    // Set mounted flag only on client side to avoid hydration issues
    useEffect(() => {
        setIsMounted(true);
    }, []);

    const fetchPortfolio = useCallback(
        async (showLoading = true, force = false) => {
            // Early return if not in browser or not mounted
            if (typeof window === 'undefined' || !isMounted) {
                return null;
            }

            // Don't fetch if killswitch is active
            if (isKilled) {
                return null;
            }

            // Check if user is authenticated
            if (!session?.access_token) {
                setError('Not authenticated. Please sign in.');
                setIsLoading(false);
                return null;
            }

            // Check cache - skip if recently fetched (unless forced)
            const now = Date.now();
            if (!force && now - lastFetchRef.current < CACHE_DURATION) {
                return portfolio;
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
                            'Authorization': `Bearer ${session.access_token}`,
                            'Cache-Control': 'no-cache',
                            'Content-Type': 'application/json',
                        },
                        method: 'GET',
                    };

                    const response = await fetch(url, fetchOptions);
                    clearTimeout(timeoutId);

                    if (!response.ok) {
                        let errorText: string = '';
                        let errorData: any = null;
                        let errorMessage = `HTTP ${response.status}`;
                        
                        try {
                            // Clone the response to read it multiple times if needed
                            const responseClone = response.clone();
                            errorText = await responseClone.text();
                            console.log('[usePortfolioData] Error response status:', response.status);
                            console.log('[usePortfolioData] Error response text:', errorText);
                            
                            try {
                                errorData = JSON.parse(errorText);
                                console.log('[usePortfolioData] Parsed error data:', errorData);
                                
                                // Extract error message from various possible locations
                                // Priority: notification.message > error.message > message > error (string) > default
                                if (errorData.notification?.message) {
                                    errorMessage = errorData.notification.message;
                                } else if (errorData.error?.message) {
                                    errorMessage = errorData.error.message;
                                } else if (errorData.message) {
                                    errorMessage = errorData.message;
                                } else if (typeof errorData.error === 'string') {
                                    errorMessage = errorData.error;
                                }
                                
                                // Check if error response contains a notification
                                console.log('[usePortfolioData] Checking for notification in error response...');
                                const notification = extractAndDispatchNotification(errorData, 'portfolio-api');
                                if (notification) {
                                    console.log('[usePortfolioData] ✅ Notification extracted and dispatched:', notification);
                                    // Use the notification message as the error message if available
                                    if (notification.message) {
                                        errorMessage = notification.message;
                                    }
                                } else {
                                    console.log('[usePortfolioData] No notification found in error response');
                                }
                            } catch (parseError) {
                                console.error('[usePortfolioData] Failed to parse error JSON:', parseError);
                                console.error('[usePortfolioData] Error text that failed to parse:', errorText);
                                errorMessage = errorText || errorMessage;
                            }
                        } catch (textError) {
                            console.error('[usePortfolioData] Failed to read error response:', textError);
                        }
                        
                        throw new Error(errorMessage);
                    }

                    // Backend returns: { success: true, data: PortfolioData, timestamp: string, notification?: any }
                    const responseData = (await response.json()) as {
                        success: boolean;
                        data: PortfolioData;
                        timestamp: string;
                        notification?: any;
                    };

                    console.log('[usePortfolioData] Success response received:', {
                        success: responseData.success,
                        hasData: !!responseData.data,
                        hasNotification: !!responseData.notification,
                    });

                    // Check for notification in successful response
                    const notification = extractAndDispatchNotification(responseData, 'portfolio-api');
                    if (notification) {
                        console.log('[usePortfolioData] ✅ Notification extracted from success response');
                    }

                    if (!responseData.success || !responseData.data) {
                        throw new Error(
                            'Invalid response format: portfolio data missing',
                        );
                    }

                    setPortfolio(responseData.data);
                    setError(null);
                    setIsLoading(false);
                    lastFetchRef.current = now; // Update cache timestamp
                    return responseData.data;
                } catch (fetchError: any) {
                    clearTimeout(timeoutId);
                    throw fetchError;
                }
            } catch (error: any) {
                if (error.name !== 'AbortError') {
                    let errorMessage = error.message || 'Failed to fetch portfolio positions';
                    
                    // Provide more helpful error messages
                    if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
                        errorMessage = 'Cannot connect to backend API. Please ensure the server is running on http://localhost:3000';
                    } else if (error.message?.includes('HTTP 404')) {
                        errorMessage = 'API endpoint not found. Please check if the backend server is running.';
                    } else if (error.message?.includes('HTTP 500')) {
                        errorMessage = 'Server error. Please check the backend logs.';
                    }
                    
                    console.error('[usePortfolioData] fetchPortfolio error:', errorMessage, error);
                    setError(errorMessage);
                    setIsLoading(false);
                }
                return null;
            }
        },
        [isMounted, isKilled, session?.access_token],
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

        // Only fetch if user is authenticated
        if (session?.access_token) {
            // Initial load (force fetch on mount)
            const isInitialMount = isInitialMountRef.current;
            if (isInitialMount) {
                isInitialMountRef.current = false;
                fetchPortfolio(true, true).catch(() => {
                    // Silently handle errors - error state is already set in fetchPortfolio
                });
            }

            // Set up interval
            const interval = setInterval(() => {
                if (!isKilled && session?.access_token) {
                    fetchPortfolio(false, false).catch(() => {
                        // Silently handle errors
                    });
                }
            }, UPDATE_INTERVAL);

            // Handle visibility change with debouncing
            const handleVisibilityChange = () => {
                if (!document.hidden && !isKilled && session?.access_token) {
                    // Clear existing debounce timer
                    if (visibilityDebounceRef.current) {
                        clearTimeout(visibilityDebounceRef.current);
                    }
                    
                    // Debounce the API call
                    visibilityDebounceRef.current = setTimeout(() => {
                        // Only fetch if cache is stale
                        const now = Date.now();
                        if (now - lastFetchRef.current >= CACHE_DURATION) {
                            fetchPortfolio(false, false).catch(() => {
                                // Silently handle errors
                            });
                        }
                    }, VISIBILITY_DEBOUNCE);
                }
            };

            document.addEventListener('visibilitychange', handleVisibilityChange);

            return () => {
                clearInterval(interval);
                document.removeEventListener(
                    'visibilitychange',
                    handleVisibilityChange,
                );
                if (visibilityDebounceRef.current) {
                    clearTimeout(visibilityDebounceRef.current);
                }
            };
        } else {
            // User not authenticated - set loading to false
            setIsLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isMounted, isKilled, session?.access_token]);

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
        refetch: () => fetchPortfolio(true, true),
        formatCurrency,
        formatPercentage,
    };
}
