'use client';

import { useDhanMarketData } from '../hooks/useDhanMarketData';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';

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
    const [isSubscriptionEnabled, setIsSubscriptionEnabled] = useState(true); // Default: enabled
    const { isKilled, isMounted: isKillSwitchMounted, openKillConfirm, openRestartConfirm } = useKillSwitch();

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
                    }
                }
            } catch (error) {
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
    // Default: autoSubscribe is true (enabled by default) - but we control it via toggle
    const {
        marketData,
        isConnected: isMarketDataConnected,
        isSubscribed,
        connectionStatus: marketConnectionStatus,
        subscribe,
        unsubscribe,
    } = useDhanMarketData({
        symbol: primaryInstrument?.symbol,
        autoConnect: !!primaryInstrument?.symbol,
        autoSubscribe: isSubscriptionEnabled && !!primaryInstrument?.symbol, // Only auto-subscribe if toggle is enabled
        requestCode: 15, // 15=Subscribe Ticker, 17=Subscribe Quote, 21=Subscribe Full, 23=Subscribe Market Depth
    });

    // Handle subscription toggle - subscribe/unsubscribe based on toggle state
    useEffect(() => {
        if (!primaryInstrument?.symbol || !isMarketDataConnected) return;

        // Small delay to ensure connection is fully established
        const timeoutId = setTimeout(() => {
            if (isSubscriptionEnabled) {
                // Toggle is ON - ensure we're subscribed
                if (!isSubscribed) {
                    subscribe();
                }
            } else {
                // Toggle is OFF - ensure we're unsubscribed
                if (isSubscribed) {
                    unsubscribe();
                }
            }
        }, 100);

        return () => clearTimeout(timeoutId);
    }, [isSubscriptionEnabled, isMarketDataConnected, isSubscribed, primaryInstrument?.symbol, subscribe, unsubscribe]);

    const handleToggleSubscription = useCallback(() => {
        setIsSubscriptionEnabled((prev) => !prev);
    }, []);

    const handleKillSwitchClick = useCallback(() => {
        if (isKilled) {
            openRestartConfirm();
        } else {
            openKillConfirm();
        }
    }, [isKilled, openRestartConfirm, openKillConfirm]);

    const [priceChange, setPriceChange] = useState<{
        value: number;
        direction: 'up' | 'down' | 'neutral';
    }>({ value: 0, direction: 'neutral' });

    // Track price changes - optimized to only update when price actually changes
    useEffect(() => {
        if (marketData?.data?.lastTradedPrice) {
            const currentPrice = marketData.data.lastTradedPrice;
            const prevClose = marketData.data.dayClose || 0;

            if (prevClose > 0) {
                const change = currentPrice - prevClose;
                const changePercent = (change / prevClose) * 100;
                setPriceChange((prev) => {
                    const newValue = Math.abs(changePercent);
                    const newDirection = change > 0 ? 'up' : change < 0 ? 'down' : 'neutral';
                    // Only update if value or direction changed
                    if (prev.value === newValue && prev.direction === newDirection) {
                        return prev;
                    }
                    return {
                        value: newValue,
                        direction: newDirection,
                    };
                });
            }
        }
    }, [marketData?.data?.lastTradedPrice, marketData?.data?.dayClose]);

    const getStatusText = useMemo(() => {
        switch (connectionStatus) {
            case 'connected':
                return 'Connected';
            case 'disconnected':
                return 'Disconnected';
            default:
                return 'Connecting...';
        }
    }, [connectionStatus]);

    // Format price with 2 decimal places - memoized
    const formatPrice = useCallback((price: number | undefined): string => {
        if (price === undefined || price === null) return '--';
        return price.toFixed(2);
    }, []);

    // Get price from market data - memoized to prevent unnecessary recalculations
    const crudeoilPrice = useMemo(() => marketData?.data?.lastTradedPrice, [marketData?.data?.lastTradedPrice]);
    const isPriceLoading = useMemo(() => !marketData && isMarketDataConnected && isSubscribed, [marketData, isMarketDataConnected, isSubscribed]);
    const formattedPrice = useMemo(() => formatPrice(crudeoilPrice), [crudeoilPrice, formatPrice]);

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
                    {/* Nifty label on left, value on right (value is clickable) */}
                    <div className="nifty-data-row">
                        <span className="nifty-label">
                            {isLoadingInstrument
                                ? 'Loading...'
                                : primaryInstrument?.name || 'NIFTY'}
                        </span>
                        <div className="nifty-value-container">
                            <button
                                className={`nifty-value-button ${
                                    !isSubscriptionEnabled
                                        ? 'paused'
                                        : priceChange.direction === 'up'
                                          ? 'price-up'
                                          : priceChange.direction === 'down'
                                            ? 'price-down'
                                            : ''
                                }`}
                                onClick={handleToggleSubscription}
                                disabled={!isMarketDataConnected}
                                title={!isSubscriptionEnabled ? 'Click to resume' : 'Click to pause'}
                            >
                                {!isMarketDataConnected
                                    ? 'Connecting...'
                                    : !isSubscriptionEnabled
                                      ? 'Paused'
                                    : !isSubscribed
                                      ? 'Subscribing...'
                                      : crudeoilPrice !== undefined && crudeoilPrice !== null
                                        ? formattedPrice
                                        : isPriceLoading
                                          ? 'Loading...'
                                          : '--'}
                            </button>
                            {priceChange.value > 0 && isSubscriptionEnabled && (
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
                    </div>
                    
                    {/* Status messages */}
                    {!isMarketDataConnected && (
                        <span className="market-data-status">
                            (Connecting...)
                        </span>
                    )}
                    {isMarketDataConnected && !isSubscriptionEnabled && (
                        <span className="market-data-status">
                            (Subscription Paused)
                        </span>
                    )}
                    {isMarketDataConnected && isSubscriptionEnabled && !isSubscribed && (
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
                    <span className="status-text">{getStatusText}</span>
                    {isKillSwitchMounted ? (
                        <button
                            className="killswitch-power-button active"
                            onClick={handleKillSwitchClick}
                            title={isKilled ? 'Restart all connections' : 'Kill all connections'}
                        >
                            <svg
                                width="20"
                                height="20"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path>
                                <line x1="12" y1="2" x2="12" y2="12"></line>
                            </svg>
                        </button>
                    ) : (
                        <button
                            className="killswitch-power-button active"
                            disabled
                            title="Loading..."
                        >
                            <svg
                                width="20"
                                height="20"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path>
                                <line x1="12" y1="2" x2="12" y2="12"></line>
                            </svg>
                        </button>
                    )}
                </div>
            </div>
        </header>
    );
}
