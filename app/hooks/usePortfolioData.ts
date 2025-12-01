'use client';

import { useState, useEffect, useCallback } from 'react';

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
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPortfolio = useCallback(async () => {
    try {
      setIsLoading(true);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const url = `${API_BASE}/portfolio`;
      console.log('Fetching portfolio from:', url);

      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'Cache-Control': 'no-cache',
          'Content-Type': 'application/json',
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        let errorMessage = `HTTP ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          errorMessage = errorData.message || errorData.error || errorMessage;
        } catch {
          errorMessage = errorText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      const data = await response.json() as { portfolio: PortfolioData };
      console.log('Portfolio data received:', data);
      
      if (!data.portfolio) {
        throw new Error('Invalid response format: portfolio data missing');
      }
      
      setPortfolio(data.portfolio);
      setError(null);
      setIsLoading(false);
      return data.portfolio;
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        const errorMessage = error.message || 'Failed to fetch portfolio';
        console.error('Error fetching portfolio:', errorMessage, error);
        setError(errorMessage);
        setIsLoading(false);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    // Initial load
    fetchPortfolio();

    // Set up interval
    const interval = setInterval(fetchPortfolio, UPDATE_INTERVAL);

    // Handle visibility change
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchPortfolio();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchPortfolio]);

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
    refetch: fetchPortfolio,
    formatCurrency,
    formatPercentage,
  };
}

