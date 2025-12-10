'use client';

import { useState, useEffect, useMemo } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useOrdersDataGlobal } from '../hooks/useOrdersDataGlobal';
import {
    useMarketDataForOrders,
    InstrumentConfig,
} from '../hooks/useMarketDataForOrders';
import {
    getSpotSecurityId,
    getSpotExchangeSegment,
} from '../lib/spot-price.utils';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import PositionCard from '../components/PositionCard';
import ConfirmationDialog from '../components/ConfirmationDialog';
import ConnectionBanner from '../components/ConnectionBanner';

/**
 * Helper function to extract instrument config from an order
 */
function getInstrumentConfigFromOrder(order: {
    exchangeSegment?: string;
    securityId?: string | number;
}): InstrumentConfig | null {
    const exchangeSegment = order.exchangeSegment;
    if (!exchangeSegment) {
        return null;
    }

    // Normalize exchange segment
    let normalizedSegment = exchangeSegment;
    if (exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM') {
        normalizedSegment = 'MCX_COM';
    }

    // Get securityId from order or use default based on exchange segment
    let securityId: number;

    // For NSE_EQ, we must use the order's securityId (no fallback)
    if (normalizedSegment === 'NSE_EQ') {
        if (!order.securityId) {
            return null; // NSE_EQ requires securityId
        }
        const parsed =
            typeof order.securityId === 'string'
                ? parseInt(order.securityId, 10)
                : order.securityId;
        if (isNaN(parsed) || parsed <= 0) {
            return null; // Invalid securityId for NSE_EQ
        }
        securityId = parsed;
    } else if (order.securityId) {
        // For other segments, try to use order's securityId first
        const parsed =
            typeof order.securityId === 'string'
                ? parseInt(order.securityId, 10)
                : order.securityId;
        if (!isNaN(parsed) && parsed > 0) {
            securityId = parsed;
        } else {
            // Fallback to defaults
            if (normalizedSegment === 'MCX_COM') {
                securityId = 462523;
            } else if (normalizedSegment === 'NSE_FNO') {
                securityId = 13;
            } else {
                return null; // Skip if we don't have a valid securityId
            }
        }
    } else {
        // Use defaults based on exchange segment
        if (normalizedSegment === 'MCX_COM') {
            securityId = 462523;
        } else if (normalizedSegment === 'NSE_FNO') {
            securityId = 13;
        } else {
            return null; // Skip if we don't have a valid securityId
        }
    }

    return {
        exchangeSegment: normalizedSegment,
        securityId: securityId,
    };
}

export default function TradePage() {
    const [isMounted, setIsMounted] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncError, setSyncError] = useState<string | null>(null);
    const [selectedExchangeSegment, setSelectedExchangeSegment] = useState<string>('all');
    const { session } = useAuth();

    const { connectionStatus } = useMarketData();

    const {
        ordersData,
        isLoading: ordersLoading,
        error: ordersError,
        formatCurrency,
        formatDate,
        refetch: refetchOrders,
    } = useOrdersDataGlobal();

    // Extract unique instruments from orders for market data subscription
    // Includes both order instruments and spot instruments
    const uniqueInstruments = useMemo((): InstrumentConfig[] => {
        if (!ordersData?.orders) {
            return [];
        }

        const instrumentMap = new Map<string, InstrumentConfig>();

        ordersData.orders.forEach((order) => {
            // Add order instrument
            const config = getInstrumentConfigFromOrder(order);
            if (config) {
                const key = `${config.exchangeSegment}:${config.securityId}`;
                if (!instrumentMap.has(key)) {
                    instrumentMap.set(key, config);
                }
            }

            // Add spot instrument for this exchange segment
            const spotSegment = getSpotExchangeSegment(order.exchangeSegment);
            const spotSecurityId = getSpotSecurityId(order.exchangeSegment);
            if (spotSegment && spotSecurityId !== null) {
                const spotKey = `${spotSegment}:${spotSecurityId}`;
                if (!instrumentMap.has(spotKey)) {
                    instrumentMap.set(spotKey, {
                        exchangeSegment: spotSegment,
                        securityId: spotSecurityId,
                    });
                }
            }
        });

        return Array.from(instrumentMap.values());
    }, [ordersData?.orders]);

    // Extract unique exchange segments from orders
    const availableExchangeSegments = useMemo(() => {
        if (!ordersData?.orders) {
            return [];
        }
        const segments = new Set<string>();
        ordersData.orders.forEach((order) => {
            if (order.exchangeSegment) {
                // Normalize MCX_COMM to MCX_COM
                const normalized = order.exchangeSegment === 'MCX_COMM' 
                    ? 'MCX_COM' 
                    : order.exchangeSegment;
                segments.add(normalized);
            }
        });
        return Array.from(segments).sort();
    }, [ordersData?.orders]);

    // Filter orders based on selected exchange segment
    const filteredOrders = useMemo(() => {
        if (!ordersData?.orders) {
            return [];
        }
        if (selectedExchangeSegment === 'all') {
            return ordersData.orders;
        }
        return ordersData.orders.filter((order) => {
            const normalized = order.exchangeSegment === 'MCX_COMM' 
                ? 'MCX_COM' 
                : order.exchangeSegment;
            return normalized === selectedExchangeSegment;
        });
    }, [ordersData?.orders, selectedExchangeSegment]);

    // Use centralized market data hook for all orders
    const {
        marketDataMap,
        isConnected: isMarketDataConnected,
        subscribe: subscribeMarketData,
    } = useMarketDataForOrders({
        instruments: uniqueInstruments,
        autoConnect: true,
        autoSubscribe: true,
        requestCode: 15, // Ticker data
    });

    // Ensure subscriptions happen when instruments change
    useEffect(() => {
        if (isMarketDataConnected && uniqueInstruments.length > 0) {
            // Small delay to ensure socket is ready
            const timer = setTimeout(() => {
                subscribeMarketData();
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [isMarketDataConnected, uniqueInstruments.length, subscribeMarketData]);

    const {
        isKilled,
        showKillConfirm,
        showRestartConfirm,
        isProcessing,
        closeKillConfirm,
        closeRestartConfirm,
        kill,
        restart,
    } = useKillSwitch();

    const handleKillConfirm = async () => {
        try {
            await kill();
        } catch (error) {
            alert('Failed to kill connections. Please try again.');
        }
    };

    const handleRestartConfirm = async () => {
        try {
            await restart();
        } catch (error) {
            alert('Failed to restart connections. Please try again.');
        }
    };

    const handleSyncAndRefresh = async () => {
        if (!session?.access_token) {
            setSyncError('Not authenticated. Please sign in.');
            return;
        }

        setIsSyncing(true);
        setSyncError(null);

        try {
            // First, sync orders from DhanHQ API
            const syncResponse = await fetch('/api/v1/orders/sync', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json',
                },
            });

            if (!syncResponse.ok) {
                const errorData = await syncResponse.json().catch(() => ({}));
                const errorMessage =
                    errorData.message ||
                    errorData.error?.message ||
                    `HTTP ${syncResponse.status}`;
                throw new Error(errorMessage);
            }

            const syncResult = await syncResponse.json();
            console.log('[TradePage] Orders synced successfully:', syncResult);

            // Then, refetch orders from database
            await refetchOrders();
        } catch (error: any) {
            console.error('[TradePage] Sync error:', error);
            setSyncError(error.message || 'Failed to sync orders from DhanHQ');
        } finally {
            setIsSyncing(false);
        }
    };

    useEffect(() => {
        setIsMounted(true);
    }, []);

    if (!isMounted) {
        return (
            <>
                <Header connectionStatus="connecting" />
                <PageLayout>
                    <div className="container">
                        <main>
                            <div className="trade-content">
                                <div className="positions-section">
                                    <h2>Orders</h2>
                                    <div className="positions-grid">
                                        <div className="loading-placeholder">
                                            <div className="spinner"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </main>
                    </div>
                </PageLayout>
            </>
        );
    }

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <PageLayout>
                <div
                    className={`container ${isKilled ? 'killswitch-active' : ''}`}
                    data-killswitch-state={isKilled ? 'killed' : 'active'}
                >
                    <main>
                        <div className="trade-content">
                            {/* Orders Section */}
                            <div className="positions-section">
                                <div className="positions-header">
                                    <h2>Orders</h2>
                                    <div className="positions-header-controls">
                                        {availableExchangeSegments.length > 0 && (
                                            <select
                                                value={selectedExchangeSegment}
                                                onChange={(e) => setSelectedExchangeSegment(e.target.value)}
                                                className="exchange-segment-filter"
                                                title="Filter by exchange segment"
                                            >
                                                <option value="all">All Segments</option>
                                                {availableExchangeSegments.map((segment) => (
                                                    <option key={segment} value={segment}>
                                                        {segment}
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                        <button
                                            onClick={handleSyncAndRefresh}
                                            disabled={ordersLoading || isSyncing}
                                            className="refresh-button"
                                            title="Sync from DhanHQ and refresh orders"
                                        >
                                            {ordersLoading || isSyncing ? (
                                                <span className="button-spinner"></span>
                                            ) : (
                                                '🔄'
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {syncError && (
                                    <div
                                        className="sync-error"
                                        style={{
                                            padding: '8px 12px',
                                            marginBottom: '12px',
                                            backgroundColor: '#fee',
                                            border: '1px solid #fcc',
                                            borderRadius: '4px',
                                            color: '#c33',
                                            fontSize: '14px',
                                        }}
                                    >
                                        Sync Error: {syncError}
                                        <button
                                            onClick={() => setSyncError(null)}
                                            style={{
                                                marginLeft: '8px',
                                                padding: '2px 8px',
                                                background: 'transparent',
                                                border: '1px solid #c33',
                                                borderRadius: '4px',
                                                color: '#c33',
                                                cursor: 'pointer',
                                            }}
                                        >
                                            ✕
                                        </button>
                                    </div>
                                )}

                                {ordersLoading || isSyncing ? (
                                    <div className="positions-loading">
                                        <div className="spinner"></div>
                                        {isSyncing && (
                                            <p
                                                style={{
                                                    marginTop: '12px',
                                                    textAlign: 'center',
                                                    color: '#666',
                                                }}
                                            >
                                                Syncing orders from DhanHQ...
                                            </p>
                                        )}
                                    </div>
                                ) : ordersError ? (
                                    <div className="positions-error">
                                        <span>Error: {ordersError}</span>
                                        <button
                                            onClick={handleSyncAndRefresh}
                                            disabled={
                                                ordersLoading || isSyncing
                                            }
                                            className="retry-button"
                                        >
                                            {ordersLoading || isSyncing ? (
                                                <>
                                                    <span className="button-spinner"></span>
                                                    <span>
                                                        {isSyncing
                                                            ? 'Syncing...'
                                                            : 'Retrying...'}
                                                    </span>
                                                </>
                                            ) : (
                                                'Sync & Retry'
                                            )}
                                        </button>
                                    </div>
                                ) : !ordersData ||
                                  ordersData.orders.length === 0 ? (
                                    <div className="positions-empty">
                                        <div className="empty-state-icon">
                                            📋
                                        </div>
                                        <h3 className="empty-state-title">
                                            No orders placed in Dhan
                                        </h3>
                                        <p className="empty-state-message">
                                            There are no orders to display at
                                            the moment.
                                        </p>
                                        <button
                                            onClick={handleSyncAndRefresh}
                                            disabled={
                                                ordersLoading || isSyncing
                                            }
                                            className="empty-state-refresh-button"
                                        >
                                            {ordersLoading || isSyncing ? (
                                                <>
                                                    <span className="button-spinner"></span>
                                                    <span>
                                                        {isSyncing
                                                            ? 'Syncing...'
                                                            : 'Refreshing...'}
                                                    </span>
                                                </>
                                            ) : (
                                                <>
                                                    <span>🔄</span>
                                                    <span>
                                                        Sync from DhanHQ
                                                    </span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                ) : filteredOrders.length === 0 ? (
                                    <div className="positions-empty">
                                        <div className="empty-state-icon">
                                            🔍
                                        </div>
                                        <h3 className="empty-state-title">
                                            No orders found
                                        </h3>
                                        <p className="empty-state-message">
                                            No orders match the selected exchange segment filter.
                                        </p>
                                        <button
                                            onClick={() => setSelectedExchangeSegment('all')}
                                            className="empty-state-refresh-button"
                                        >
                                            <span>Show All Orders</span>
                                        </button>
                                    </div>
                                ) : (
                                    <div className="positions-grid">
                                        {filteredOrders.map(
                                            (order, index) => {
                                                // Get market data for this order's instrument
                                                const config =
                                                    getInstrumentConfigFromOrder(
                                                        order,
                                                    );
                                                const marketDataKey = config
                                                    ? `${config.exchangeSegment}:${config.securityId}`
                                                    : null;
                                                const orderMarketData =
                                                    marketDataKey
                                                        ? marketDataMap.get(
                                                              marketDataKey,
                                                          )
                                                        : null;

                                                return (
                                                    <PositionCard
                                                        key={`order-${order.orderId || order.symbol}-${index}`}
                                                        order={order}
                                                        formatCurrency={
                                                            formatCurrency
                                                        }
                                                        formatDate={formatDate}
                                                        onUpdate={refetchOrders}
                                                        marketData={
                                                            orderMarketData
                                                        }
                                                        isMarketDataConnected={
                                                            isMarketDataConnected
                                                        }
                                                        marketDataMap={
                                                            marketDataMap
                                                        }
                                                        isLatest={index === 0}
                                                    />
                                                );
                                            },
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </main>
                </div>
            </PageLayout>

            <ConfirmationDialog
                isOpen={showKillConfirm}
                title="Kill All Connections"
                message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
                confirmText="Kill All"
                cancelText="Cancel"
                type="danger"
                onConfirm={handleKillConfirm}
                onCancel={closeKillConfirm}
                isLoading={isProcessing}
            />

            <ConfirmationDialog
                isOpen={showRestartConfirm}
                title="Restart All Connections"
                message="Are you sure you want to restart all API and WebSocket connections? This will reconnect all data feeds."
                confirmText="Restart All"
                cancelText="Cancel"
                type="info"
                onConfirm={handleRestartConfirm}
                onCancel={closeRestartConfirm}
                isLoading={isProcessing}
            />
        </>
    );
}
