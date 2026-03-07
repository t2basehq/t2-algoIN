'use client';

import CustomLoader from './CustomLoader';
import { useDhanMarketData } from '../hooks/useDhanMarketData';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useMarketData } from '../hooks/useMarketData';
import { useAuth } from '../contexts/AuthContext';
import { useUnreadNotificationCount } from '../hooks/useUnreadNotificationCount';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { apiFetch } from '../lib/apiClient';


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
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
    const {
        isKilled,
        isMounted: isKillSwitchMounted,
        openKillConfirm,
        openRestartConfirm,
    } = useKillSwitch();
    const { isMarketOpen, isPreMarket } = useMarketData();
    const { user, isAuthenticated, signOut } = useAuth();
    const { unreadCount } = useUnreadNotificationCount();
    const router = useRouter();
    const pathname = usePathname();

    // Fetch primary instrument from backend (single source of truth)
    useEffect(() => {
        const fetchPrimaryInstrument = async () => {
            try {
                const response = await apiFetch(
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
    }, [
        isSubscriptionEnabled,
        isMarketDataConnected,
        isSubscribed,
        primaryInstrument?.symbol,
        subscribe,
        unsubscribe,
    ]);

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
    const [lastKnownPrice, setLastKnownPrice] = useState<number | null>(null);

    // Track price changes - optimized to only update when price actually changes
    // Don't update if kill switch is active
    useEffect(() => {
        if (isKilled) return; // Don't update price when killed

        if (marketData?.data?.lastTradedPrice) {
            const currentPrice = marketData.data.lastTradedPrice;
            const prevClose = marketData.data.dayClose || 0;

            // Store the last known price
            setLastKnownPrice(currentPrice);

            if (prevClose > 0) {
                const change = currentPrice - prevClose;
                const changePercent = (change / prevClose) * 100;
                setPriceChange((prev) => {
                    const newValue = Math.abs(changePercent);
                    const newDirection =
                        change > 0 ? 'up' : change < 0 ? 'down' : 'neutral';
                    // Only update if value or direction changed
                    if (
                        prev.value === newValue &&
                        prev.direction === newDirection
                    ) {
                        return prev;
                    }
                    return {
                        value: newValue,
                        direction: newDirection,
                    };
                });
            }
        }
    }, [
        marketData?.data?.lastTradedPrice,
        marketData?.data?.dayClose,
        isKilled,
    ]);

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
            maximumFractionDigits: 2,
        });
    }, []);

    // Get price from market data - memoized to prevent unnecessary recalculations
    // When killed, use last known price instead of current market data
    const crudeoilPrice = useMemo(() => {
        if (isKilled) {
            return lastKnownPrice ?? marketData?.data?.lastTradedPrice;
        }
        return marketData?.data?.lastTradedPrice;
    }, [marketData?.data?.lastTradedPrice, isKilled, lastKnownPrice]);
    const isPriceLoading = useMemo(() => {
        if (isKilled) return false; // Don't show loading when killed
        return !marketData && isMarketDataConnected && isSubscribed;
    }, [marketData, isMarketDataConnected, isSubscribed, isKilled]);
    const formattedPrice = useMemo(
        () => formatPrice(crudeoilPrice),
        [crudeoilPrice, formatPrice],
    );

    const handleSignOut = async () => {
        try {
            // Navigate to login first to prevent redirect loops
            router.replace('/login');
            // Then sign out (this will clear auth state)
            await signOut();
        } catch (error) {
            console.error('Error signing out:', error);
            // Even on error, ensure we're on login page
            router.replace('/login');
        }
    };

    const getAvatarUrl = () => {
        if (!user) return null;

        // Check multiple possible locations for avatar URL (Google OAuth stores it in different places)
        const avatarUrl =
            user.user_metadata?.avatar_url ||
            user.user_metadata?.picture ||
            user.user_metadata?.avatar ||
            user.identities?.[0]?.identity_data?.avatar_url ||
            user.identities?.[0]?.identity_data?.picture ||
            null;

        // Debug: Log user object structure if avatar not found (only in development)
        if (!avatarUrl && process.env.NODE_ENV === 'development') {
            console.log('[Header] User object:', {
                hasUser: !!user,
                userMetadata: user.user_metadata,
                identities: user.identities,
            });
        }

        return avatarUrl;
    };

    const getUserInitials = () => {
        if (!user) return '?';
        const email = user.email || '';
        const name =
            user.user_metadata?.full_name || user.user_metadata?.name || email;
        if (name.includes(' ')) {
            return name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .toUpperCase()
                .slice(0, 2);
        }
        return name[0]?.toUpperCase() || '?';
    };

    const getUserDisplayName = () => {
        if (!user) return 'User';
        return (
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            user.email?.split('@')[0] ||
            'User'
        );
    };

    return (
        <header>
            <div className="header-inner">
                <div
                    className="header-content"
                    style={{
                        opacity: isKilled ? 0.4 : 1,
                        filter: isKilled
                            ? 'grayscale(0.6) brightness(0.6)'
                            : 'none',
                        pointerEvents: isKilled ? 'none' : 'auto',
                        transition:
                            'opacity 0.3s ease-in-out, filter 0.3s ease-in-out',
                    }}
                >
                    <div className="logo-container">
                        <div className="logo-circle">
                            <span className="logo-text">T2</span>
                        </div>
                    </div>
                    <div className="nifty-indicator">
                        <span className="nifty-label">Nifty 50</span>
                        <span
                            className={`nifty-value ${isKilled
                                    ? 'killed'
                                    : !isMarketDataConnected
                                        ? ''
                                        : !isSubscriptionEnabled
                                            ? 'paused'
                                            : priceChange.direction === 'up'
                                                ? 'price-up'
                                                : priceChange.direction === 'down'
                                                    ? 'price-down'
                                                    : ''
                                }`}
                        >
                            {isKilled ? (
                                lastKnownPrice !== null ||
                                    (crudeoilPrice !== undefined &&
                                        crudeoilPrice !== null) ? (
                                    formattedPrice
                                ) : (
                                    '--'
                                )
                            ) : !isMarketDataConnected ? (
                                <CustomLoader size="sm" />
                            ) : !isSubscriptionEnabled ? (
                                'Paused'
                            ) : !isSubscribed ? (
                                <CustomLoader size="sm" />
                            ) : crudeoilPrice !== undefined &&
                                crudeoilPrice !== null ? (
                                formattedPrice
                            ) : isPriceLoading ? (
                                <CustomLoader size="sm" />
                            ) : (
                                '--'
                            )}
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
                        <Link
                            href="/automate"
                            className={`nav-link ${pathname === '/automate' || pathname.startsWith('/automate/') ? 'active' : ''}`}
                        >
                            Automate
                        </Link>
                        <Link
                            href="/instruments"
                            className={`nav-link ${pathname === '/instruments' || pathname.startsWith('/instruments/') ? 'active' : ''}`}
                        >
                            Instruments
                        </Link>
                    </nav>
                </div>
                <div className="header-right">
                    <div
                        className="market-status-indicator"
                        style={{
                            opacity: isKilled ? 0.4 : 1,
                            filter: isKilled
                                ? 'grayscale(0.6) brightness(0.6)'
                                : 'none',
                            pointerEvents: isKilled ? 'none' : 'auto',
                            transition:
                                'opacity 0.3s ease-in-out, filter 0.3s ease-in-out',
                        }}
                    >
                        <span
                            className={`market-status-dot ${isPreMarket
                                    ? 'market-pre-market'
                                    : isMarketOpen
                                        ? 'market-open'
                                        : 'market-closed'
                                }`}
                        ></span>
                        <span className="market-status-text">
                            {isPreMarket
                                ? 'Pre Market Session'
                                : isMarketOpen
                                    ? 'Market Open'
                                    : 'Market Closed'}
                        </span>
                    </div>
                    <div
                        className="status-indicator"
                        style={{
                            opacity: 1,
                            filter: 'none',
                            pointerEvents: 'auto',
                            position: 'relative',
                            zIndex: 10000,
                        }}
                    >
                        <span
                            className={`status-dot ${connectionStatus === 'connected'
                                    ? 'connected'
                                    : connectionStatus === 'disconnected'
                                        ? 'disconnected'
                                        : ''
                                }`}
                            style={{
                                opacity: 1,
                                filter: 'none',
                            }}
                        />
                        <span className="status-text">{getStatusText}</span>
                        {isKillSwitchMounted ? (
                            <button
                                className="killswitch-power-button active"
                                onClick={handleKillSwitchClick}
                                title={
                                    isKilled
                                        ? 'Restart all connections'
                                        : 'Kill all connections'
                                }
                                style={{
                                    opacity: 1,
                                    filter: 'none',
                                    pointerEvents: 'auto',
                                    position: 'relative',
                                    zIndex: 10001,
                                }}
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
                        style={{
                            opacity: isKilled ? 0.4 : 1,
                            filter: isKilled
                                ? 'grayscale(0.6) brightness(0.6)'
                                : 'none',
                            pointerEvents: isKilled ? 'none' : 'auto',
                            transition:
                                'opacity 0.3s ease-in-out, filter 0.3s ease-in-out',
                        }}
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
                        {unreadCount > 0 && (
                            <span className="notification-badge" aria-label={`${unreadCount} unread notifications`}>
                                {unreadCount > 99 ? '99+' : unreadCount}
                            </span>
                        )}
                    </Link>
                    {isAuthenticated ? (
                        <div
                            className="user-menu"
                            onMouseEnter={() => setIsUserMenuOpen(true)}
                            onMouseLeave={() => setIsUserMenuOpen(false)}
                            style={{
                                opacity: isKilled ? 0.4 : 1,
                                filter: isKilled
                                    ? 'grayscale(0.6) brightness(0.6)'
                                    : 'none',
                                pointerEvents: isKilled ? 'none' : 'auto',
                                transition:
                                    'opacity 0.3s ease-in-out, filter 0.3s ease-in-out',
                            }}
                        >
                            <Link
                                href="/profile"
                                className={`profile-icon-button ${pathname === '/profile' ? 'active' : ''}`}
                                title={getUserDisplayName()}
                            >
                                <div className="user-avatar">
                                    {getAvatarUrl() ? (
                                        <img
                                            src={getAvatarUrl()!}
                                            alt={getUserDisplayName()}
                                            className="user-avatar-img"
                                            onError={(e) => {
                                                // Fallback to initials if image fails to load
                                                const target =
                                                    e.target as HTMLImageElement;
                                                target.style.display = 'none';
                                                const parent =
                                                    target.parentElement;
                                                if (
                                                    parent &&
                                                    !parent.querySelector(
                                                        '.user-avatar-initials',
                                                    )
                                                ) {
                                                    const initials =
                                                        document.createElement(
                                                            'span',
                                                        );
                                                    initials.className =
                                                        'user-avatar-initials';
                                                    initials.textContent =
                                                        getUserInitials();
                                                    parent.appendChild(
                                                        initials,
                                                    );
                                                }
                                            }}
                                        />
                                    ) : (
                                        <span className="user-avatar-initials">
                                            {getUserInitials()}
                                        </span>
                                    )}
                                </div>
                            </Link>
                            <div
                                className={`user-menu-dropdown ${isUserMenuOpen ? 'open' : ''}`}
                            >
                                <div className="user-menu-header">
                                    <div className="user-menu-avatar">
                                        {getAvatarUrl() ? (
                                            <img
                                                src={getAvatarUrl()!}
                                                alt={getUserDisplayName()}
                                                onError={(e) => {
                                                    // Fallback to initials if image fails to load
                                                    const target =
                                                        e.target as HTMLImageElement;
                                                    target.style.display =
                                                        'none';
                                                    const parent =
                                                        target.parentElement;
                                                    if (
                                                        parent &&
                                                        !parent.querySelector(
                                                            'span',
                                                        )
                                                    ) {
                                                        const initials =
                                                            document.createElement(
                                                                'span',
                                                            );
                                                        initials.textContent =
                                                            getUserInitials();
                                                        parent.appendChild(
                                                            initials,
                                                        );
                                                    }
                                                }}
                                            />
                                        ) : (
                                            <span>{getUserInitials()}</span>
                                        )}
                                    </div>
                                    <div className="user-menu-info">
                                        <div className="user-menu-name">
                                            {getUserDisplayName()}
                                        </div>
                                        <div className="user-menu-email">
                                            {user?.email ||
                                                user?.user_metadata?.email ||
                                                user?.identities?.[0]
                                                    ?.identity_data?.email ||
                                                'No email available'}
                                        </div>
                                    </div>
                                </div>
                                <div className="user-menu-divider"></div>
                                <Link
                                    href="/profile"
                                    className="user-menu-item"
                                >
                                    <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                        <circle cx="12" cy="7" r="4"></circle>
                                    </svg>
                                    <span>Profile</span>
                                </Link>
                                <button
                                    onClick={handleSignOut}
                                    className="user-menu-item user-menu-signout"
                                >
                                    <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                                        <polyline points="16 17 21 12 16 7"></polyline>
                                        <line
                                            x1="21"
                                            y1="12"
                                            x2="9"
                                            y2="12"
                                        ></line>
                                    </svg>
                                    <span>Sign Out</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <Link
                            href="/login"
                            className={`profile-icon-button ${pathname === '/login' ? 'active' : ''}`}
                            title="Sign In"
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
                                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
                                <polyline points="10 17 15 12 10 7"></polyline>
                                <line x1="15" y1="12" x2="3" y2="12"></line>
                            </svg>
                        </Link>
                    )}
                </div>
            </div>
        </header>
    );
}
