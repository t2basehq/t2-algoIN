'use client';

import { useDhanMarketData } from '../hooks/useDhanMarketData';
import { useEffect, useState } from 'react';

interface HeaderProps {
    connectionStatus: 'connected' | 'disconnected' | 'connecting';
}

interface PrimaryInstrument {
    ExchangeSegment: string;
    SecurityId: number;
    name: string;
    symbol: string;
}

export default function Header({ connectionStatus }: HeaderProps) {
    const [primaryInstrument, setPrimaryInstrument] =
        useState<PrimaryInstrument | null>(null);
    const [isLoadingInstrument, setIsLoadingInstrument] = useState(true);

    // Fetch primary instrument from backend (single source of truth)
    useEffect(() => {
        const fetchPrimaryInstrument = async () => {
            try {
                const response = await fetch(
                    '/api/v1/market/primary-instrument',
                );
                if (response.ok) {
                    const result = await response.json();
                    if (result.success && result.data) {
                        setPrimaryInstrument(result.data);
                        console.log(
                            '✅ Primary instrument loaded from backend:',
                            result.data,
                        );
                    }
                }
            } catch (error) {
                console.error('Failed to fetch primary instrument:', error);
                // Fallback to default
                setPrimaryInstrument({
                    ExchangeSegment: 'IDX_I',
                    SecurityId: 13,
                    name: 'NIFTY',
                    symbol: 'NIFTY',
                });
            } finally {
                setIsLoadingInstrument(false);
            }
        };

        fetchPrimaryInstrument();
    }, []);

    // Real-time market data from DhanHQ
    // Uses primary instrument from backend API
    const {
        marketData,
        isConnected: isMarketDataConnected,
        isSubscribed,
        connectionStatus: marketConnectionStatus,
    } = useDhanMarketData({
        symbol: primaryInstrument?.symbol,
        autoConnect: !!primaryInstrument?.symbol,
        autoSubscribe: !!primaryInstrument?.symbol,
        requestCode: 15, // 15=Subscribe Ticker, 17=Subscribe Quote, 21=Subscribe Full, 23=Subscribe Market Depth
    });

    const [priceChange, setPriceChange] = useState<{
        value: number;
        direction: 'up' | 'down' | 'neutral';
    }>({ value: 0, direction: 'neutral' });

    // Track price changes
    useEffect(() => {
        if (marketData?.data.lastTradedPrice) {
            const currentPrice = marketData.data.lastTradedPrice;
            const prevClose = marketData.data.dayClose || 0;

            if (prevClose > 0) {
                const change = currentPrice - prevClose;
                const changePercent = (change / prevClose) * 100;
                setPriceChange({
                    value: Math.abs(changePercent),
                    direction:
                        change > 0 ? 'up' : change < 0 ? 'down' : 'neutral',
                });
            }
        }
    }, [marketData]);

    const getStatusText = () => {
        switch (connectionStatus) {
            case 'connected':
                return 'Connected';
            case 'disconnected':
                return 'Disconnected';
            default:
                return 'Connecting...';
        }
    };

    // Format price with 2 decimal places
    const formatPrice = (price: number | undefined): string => {
        if (price === undefined || price === null) return '--';
        return price.toFixed(2);
    };

    // Get Crudeoil price
    const crudeoilPrice = marketData?.data.lastTradedPrice;
    const isPriceLoading = !marketData && isMarketDataConnected && isSubscribed;

    return (
        <header>
            <div className="header-content">
                <h1>📈 Trade Automation</h1>
                <p className="subtitle">
                    Indian Stock Market Automation Dashboard
                </p>
            </div>
            <div className="header-right">
                <div className="nifty-indicator">
                    <span className="nifty-label">
                        {isLoadingInstrument
                            ? 'Loading...'
                            : primaryInstrument?.name || 'NIFTY'}
                    </span>
                    <div className="nifty-value-container">
                        <span
                            className={`nifty-value ${
                                priceChange.direction === 'up'
                                    ? 'price-up'
                                    : priceChange.direction === 'down'
                                      ? 'price-down'
                                      : ''
                            }`}
                        >
                            {isPriceLoading
                                ? 'Loading...'
                                : formatPrice(crudeoilPrice)}
                        </span>
                        {priceChange.value > 0 && (
                            <span
                                className={`price-change ${
                                    priceChange.direction === 'up'
                                        ? 'change-up'
                                        : 'change-down'
                                }`}
                            >
                                {priceChange.direction === 'up' ? '↑' : '↓'}{' '}
                                {priceChange.value.toFixed(2)}%
                            </span>
                        )}
                    </div>
                    {!isMarketDataConnected && (
                        <span className="market-data-status">
                            (Connecting...)
                        </span>
                    )}
                    {isMarketDataConnected && !isSubscribed && (
                        <span className="market-data-status">
                            (Subscribing...)
                        </span>
                    )}
                </div>
                <div className="status-indicator">
                    <span
                        className={`status-dot ${
                            connectionStatus === 'connected'
                                ? 'connected'
                                : connectionStatus === 'disconnected'
                                  ? 'disconnected'
                                  : ''
                        }`}
                    />
                    <span className="status-text">{getStatusText()}</span>
                </div>
            </div>
        </header>
    );
}
