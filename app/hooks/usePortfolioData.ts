'use client';

import useSWR from 'swr';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { extractAndDispatchNotification } from '../lib/api-utils';
import { apiFetch } from '../lib/apiClient';


const API_BASE = '/api';

interface PortfolioPosition {
    dhanClientId?: string;
    securityId: string;
    symbol: string;
    tradingsymbol?: string;
    tradingSymbol?: string;
    exchange: string;
    exchangeSegment?: string;
    productType: string;
    positionType?: string;
    quantity: number;
    averagePrice: number;
    buyAvg?: number;
    costPrice?: number;
    lastPrice: number;
    ltp?: number;
    currentValue: number;
    pnl: number;
    pnlPercentage: number;
    realizedProfit?: number;
    unrealizedProfit?: number;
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

    // SWR native fetcher function
    const fetcher = async (url: string) => {
        const response = await apiFetch(url, {
            headers: {
                'Authorization': `Bearer ${session?.access_token}`,
                'Content-Type': 'application/json',
            },
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `HTTP ${response.status}`;
            
            try {
                const errorData = JSON.parse(errorText);
                
                if (errorData.notification?.message) {
                    errorMessage = errorData.notification.message;
                } else if (errorData.error?.message) {
                    errorMessage = errorData.error.message;
                } else if (errorData.message) {
                    errorMessage = errorData.message;
                } else if (typeof errorData.error === 'string') {
                    errorMessage = errorData.error;
                }
                
                const notification = extractAndDispatchNotification(errorData, 'portfolio-api');
                if (notification && notification.message) {
                    errorMessage = notification.message;
                }
            } catch (err) {
                errorMessage = errorText || errorMessage;
            }
            throw new Error(errorMessage);
        }

        const responseData = await response.json();
        extractAndDispatchNotification(responseData, 'portfolio-api');

        if (!responseData.success || !responseData.data) {
            throw new Error('Invalid response format: portfolio data missing');
        }

        return responseData.data as PortfolioData;
    };

    // Construct the SWR hook
    // It will only execute if the user is authenticated and the killswitch is OFF.
    // It handles deduplication, focus-revalidation, and background polling natively out of the box.
    const { data, error, isLoading, mutate } = useSWR<PortfolioData>(
        session?.access_token && !isKilled ? `${API_BASE}/v1/portfolio/positions` : null,
        fetcher,
        {
            refreshInterval: 30000,          // Poll every 30 seconds
            revalidateOnFocus: true,         // Fetch aggressively on tab switch
            dedupingInterval: 15000,         // Dedupe identical requests within 15 seconds
            errorRetryCount: 3,              // Automatically retry 3 times on drop
            keepPreviousData: true,          // Don't flash loading states on background refresh
        }
    );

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
        portfolio: data || null,
        isLoading,
        error: error ? error.message : null,
        refetch: () => mutate(),
        formatCurrency,
        formatPercentage,
    };
}
