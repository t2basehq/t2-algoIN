'use client';

import { useDhanMarketData } from '../hooks/useDhanMarketData';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useMarketData } from '../hooks/useMarketData';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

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
    const { isMarketOpen } = useMarketData();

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

    // Format price with 2 decimal places and comma separators - memoized
    const formatPrice = useCallback((price: number | undefined): string => {
        if (price === undefined || price === null) return '--';
        return price.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }, []);

    // Get price from market data - memoized to prevent unnecessary recalculations
    const crudeoilPrice = useMemo(() => marketData?.data?.lastTradedPrice, [marketData?.data?.lastTradedPrice]);
    const isPriceLoading = useMemo(() => !marketData && isMarketDataConnected && isSubscribed, [marketData, isMarketDataConnected, isSubscribed]);
    const formattedPrice = useMemo(() => formatPrice(crudeoilPrice), [crudeoilPrice, formatPrice]);
    const pathname = usePathname();

    return (
        <header>
            <div className="header-inner">
                <div className="header-content">
                    <div className="logo-container">
                        <div className="logo-circle">
                            <span className="logo-text">T2</span>
                        </div>
                    </div>
                    <div className="nifty-indicator">
                        <span className="nifty-label">Nifty 50</span>
                        <span className={`nifty-value ${
                            !isMarketDataConnected
                                ? ''
                                : !isSubscriptionEnabled
                                  ? 'paused'
                                  : priceChange.direction === 'up'
                                    ? 'price-up'
                                    : priceChange.direction === 'down'
                                      ? 'price-down'
                                      : ''
                        }`}>
                            {!isMarketDataConnected
                                ? <span className="nifty-loader"></span>
                                : !isSubscriptionEnabled
                                  ? 'Paused'
                                  : !isSubscribed
                                    ? <span className="nifty-loader"></span>
                                    : crudeoilPrice !== undefined && crudeoilPrice !== null
                                      ? formattedPrice
                                      : isPriceLoading
                                        ? <span className="nifty-loader"></span>
                                        : '--'}
                        </span>
                    </div>
                    <nav className="header-nav">
                        <Link 
                            href="/" 
                            className={`nav-link ${pathname === '/' ? 'active' : ''}`}
                        >
                            Home
                        </Link>
                        <Link 
                            href="/trade" 
                            className={`nav-link ${pathname === '/trade' ? 'active' : ''}`}
                        >
                            Trade
                        </Link>
                    </nav>
                </div>
                <div className="header-right">
                    <div className="market-status-indicator">
                        <span className={`market-status-dot ${isMarketOpen ? 'market-open' : 'market-closed'}`}></span>
                        <span className="market-status-text">
                            {isMarketOpen ? 'Market Open' : 'Market Closed'}
                        </span>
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
                <Link 
                    href="/notifications" 
                    className={`notification-icon-button ${pathname === '/notifications' ? 'active' : ''}`}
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
                        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                    </svg>
                </Link>
                <Link 
                    href="/profile" 
                    className={`profile-icon-button ${pathname === '/profile' ? 'active' : ''}`}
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
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                        <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                </Link>
            </div>
            </div>
        </header>
    );
}
