'use client';

import { useState, useEffect, useMemo } from 'react';
import { useDhanMarketData } from '../hooks/useDhanMarketData';
import { MarketData } from '../hooks/useDhanMarketData';
import { MarketDataMap } from '../hooks/useMarketDataForOrders';
import { useSpotPrice } from '../hooks/useSpotPrice';
import ConfirmationDialog from './ConfirmationDialog';
import CustomLoader from './CustomLoader';
import { apiFetch } from '../lib/apiClient';


interface Order {
    orderId: string;
    orderStatus: string;
    orderType?: string;
    exchangeOrderId?: string;
    exchangeSegment?: string;
    productType?: string;
    securityId?: string;
    symbol: string;
    tradingsymbol?: string;
    tradingSymbol?: string;
    transactionType?: string;
    quantity: number;
    disclosedQuantity?: number;
    price?: number;
    triggerPrice?: number;
    validity?: string;
    variety?: string;
    exchange?: string;
    orderDateTime?: string;
    orderEntryTime?: string;
    orderModifyTime?: string;
    orderCancelTime?: string;
    filledQuantity?: number;
    pendingQuantity?: number;
    cancelledQuantity?: number;
    averagePrice?: number;
    message?: string;
    s1_sp_data?: number | null;
    s2_sp_data?: number | null;
    is_s2?: boolean;
    is_tp1_hit?: boolean;
    is_tp2_hit?: boolean;
    tp1_hit_at?: string | null;
    tp2_hit_at?: string | null;
    isComparingS1?: boolean;
    isComparingS2?: boolean;
    [key: string]: any;
}

interface PositionCardProps {
    order: Order;
    formatCurrency: (value: number) => string;
    formatDate: (dateString?: string) => string;
    onUpdate?: () => void;
    marketData?: MarketData | null;
    isMarketDataConnected?: boolean;
    marketDataMap?: MarketDataMap;
    isLatest?: boolean;
}

function getOrderStatusColor(status: string): string {
    const statusUpper = status.toUpperCase();
    if (statusUpper.includes('COMPLETE') || statusUpper.includes('FILLED')) {
        return 'status-success';
    } else if (
        statusUpper.includes('PENDING') ||
        statusUpper.includes('OPEN') ||
        statusUpper.includes('TRANSIT')
    ) {
        return 'status-warning';
    } else if (
        statusUpper.includes('CANCELLED') ||
        statusUpper.includes('REJECTED') ||
        statusUpper.includes('FAILED')
    ) {
        return 'status-error';
    }
    return 'status-info';
}

function getStatusColorValue(status: string): string {
    const statusUpper = status.toUpperCase();
    if (statusUpper.includes('COMPLETE') || statusUpper.includes('FILLED')) {
        return '#10b981'; // success-color
    } else if (
        statusUpper.includes('PENDING') ||
        statusUpper.includes('OPEN') ||
        statusUpper.includes('TRANSIT')
    ) {
        return '#f59e0b'; // warning-color
    } else if (
        statusUpper.includes('CANCELLED') ||
        statusUpper.includes('REJECTED') ||
        statusUpper.includes('FAILED')
    ) {
        return '#ef4444'; // danger-color
    }
    return '#06b6d4'; // info-color
}

function getExchangeSegmentColor(exchangeSegment: string | undefined): string {
    if (!exchangeSegment) {
        return '#6b7280'; // gray for unknown
    }

    const normalized =
        exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM'
            ? 'MCX_COM'
            : exchangeSegment;

    const colorMap: Record<string, string> = {
        MCX_COM: '#f59e0b', // Orange/Amber for Commodities
        NSE_FNO: '#3b82f6', // Blue for Futures & Options
        NSE_EQ: '#10b981', // Green for NSE Equity
        BSE_EQ: '#8b5cf6', // Purple for BSE Equity
        IDX_I: '#ef4444', // Red for Index
        NCDEX: '#ec4899', // Pink for NCDEX
        BSE_FNO: '#14b8a6', // Teal for BSE FNO
    };

    return colorMap[normalized] || '#6b7280'; // Default gray for unknown segments
}

function formatExchangeSegment(exchangeSegment: string | undefined): string {
    if (!exchangeSegment) {
        return 'N/A';
    }

    // Normalize MCX_COMM to MCX_COM
    if (exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM') {
        return 'MCX_COM';
    }

    return exchangeSegment;
}

export default function PositionCard({
    order,
    formatCurrency,
    formatDate,
    onUpdate,
    marketData: orderMarketData,
    isMarketDataConnected: isOrderConnected = false,
    marketDataMap = new Map(),
    isLatest = false,
}: PositionCardProps) {
    const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
    const [swing1, setSwing1] = useState<string>('');
    const [swing2, setSwing2] = useState<string>('');
    const [isS2, setIsS2] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
    const [primaryInstrument, setPrimaryInstrument] = useState<{
        symbol: string;
        ExchangeSegment: string;
        SecurityId: number;
    } | null>(null);
    const [isStopComparingDialogOpen, setIsStopComparingDialogOpen] =
        useState(false);
    const [stopComparingSwing, setStopComparingSwing] = useState<
        's1' | 's2' | null
    >(null);
    const [isStopping, setIsStopping] = useState(false);
    const [isDeleteSwingDialogOpen, setIsDeleteSwingDialogOpen] =
        useState(false);
    const [deleteSwingType, setDeleteSwingType] = useState<'s1' | 's2' | null>(
        null,
    );
    const [isDeleting, setIsDeleting] = useState(false);

    const tradingSymbol =
        order.tradingsymbol || order.tradingSymbol || order.symbol || 'N/A';
    const orderType = order.orderType || 'N/A';
    const quantity = order.quantity || 0;
    const price = order.price || 0;
    const orderStatus = order.orderStatus || 'UNKNOWN';
    const statusColorClass = getOrderStatusColor(orderStatus);
    const isCancelled =
        orderStatus.toUpperCase().includes('CANCELLED') ||
        orderStatus.toUpperCase().includes('CANCELED');

    // Determine if we have instrument config for this order
    const getInstrumentConfig = () => {
        const exchangeSegment = order.exchangeSegment;
        if (!exchangeSegment) {
            return null;
        }
        // Handle both MCX_COMM and MCX_COM (normalize to MCX_COM for backend)
        if (exchangeSegment === 'MCX_COMM' || exchangeSegment === 'MCX_COM') {
            return {
                exchangeSegment: 'MCX_COM', // Backend expects MCX_COM
                securityId: 462523,
            };
        } else if (exchangeSegment === 'NSE_FNO') {
            return {
                exchangeSegment: 'NSE_FNO',
                securityId: 13,
            };
        } else if (exchangeSegment === 'NSE_EQ') {
            // For NSE_EQ, use the order's own securityId
            const securityId = order.securityId
                ? typeof order.securityId === 'string'
                    ? parseInt(order.securityId, 10)
                    : order.securityId
                : null;

            if (securityId && !isNaN(securityId) && securityId > 0) {
                return {
                    exchangeSegment: 'NSE_EQ',
                    securityId: securityId,
                };
            }
        }
        return null;
    };

    const instrumentConfig = getInstrumentConfig();

    // Fetch primary instrument (Nifty) configuration for modal
    useEffect(() => {
        const fetchPrimaryInstrument = async () => {
            try {
                const response = await apiFetch(
                    '/api/v1/market/primary-instrument',
                );
                if (response.ok) {
                    const result = await response.json();
                    if (result.success && result.data) {
                        setPrimaryInstrument({
                            symbol: result.data.symbol || 'NIFTY',
                            ExchangeSegment:
                                result.data.ExchangeSegment || 'IDX_I',
                            SecurityId: result.data.SecurityId || 13,
                        });
                    }
                }
            } catch (error) {
                // Fallback to default Nifty config
                setPrimaryInstrument({
                    symbol: 'NIFTY',
                    ExchangeSegment: 'IDX_I',
                    SecurityId: 13,
                });
            }
        };
        fetchPrimaryInstrument();
    }, []);

    // Subscribe to Nifty market data - connect/subscribe when modal opens
    const {
        marketData: niftyData,
        isConnected: isNiftyConnected,
        connect: connectNifty,
        subscribe: subscribeNifty,
        unsubscribe: unsubscribeNifty,
        disconnect: disconnectNifty,
    } = useDhanMarketData({
        symbol: primaryInstrument?.symbol,
        autoConnect: false, // Manual control
        autoSubscribe: false, // Manual control
        requestCode: 15, // Ticker data
    });

    // Get spot price for this order's exchange segment
    const isNSEFNO = order.exchangeSegment === 'NSE_FNO';
    const isNSEEQ = order.exchangeSegment === 'NSE_EQ';

    // Parse securityId for NSE_EQ orders
    const orderSecurityId = useMemo(() => {
        if (isNSEEQ && order.securityId) {
            const parsed =
                typeof order.securityId === 'string'
                    ? parseInt(order.securityId, 10)
                    : order.securityId;
            return !isNaN(parsed) && parsed > 0 ? parsed : null;
        }
        return null;
    }, [isNSEEQ, order.securityId]);

    // Subscribe to order's own securityId for NSE_EQ orders when popup opens
    const {
        marketData: orderSecurityData,
        isConnected: isOrderSecurityConnected,
        connect: connectOrderSecurity,
        subscribe: subscribeOrderSecurity,
        unsubscribe: unsubscribeOrderSecurity,
        disconnect: disconnectOrderSecurity,
    } = useDhanMarketData({
        exchangeSegment: isNSEEQ ? 'NSE_EQ' : undefined,
        securityId: orderSecurityId || undefined,
        autoConnect: false, // Manual control
        autoSubscribe: false, // Manual control
        requestCode: 15, // Ticker data
    });

    const {
        spotPrice: spotPriceFromMap,
        isLoading: isSpotPriceLoadingFromMap,
        isSupported: isSpotPriceSupportedFromMap,
        isConnected: isSpotPriceConnected,
    } = useSpotPrice({
        exchangeSegment: order.exchangeSegment,
        marketDataMap: marketDataMap,
        isConnected: isOrderConnected,
    });

    // For NSE_EQ orders, they are supported if we have a valid securityId
    // For other orders, use the support status from spot price utility
    const isSpotPriceSupported = useMemo(() => {
        if (isNSEEQ) {
            // NSE_EQ orders are supported if we have a valid securityId
            return orderSecurityId !== null && orderSecurityId !== undefined;
        }
        return isSpotPriceSupportedFromMap;
    }, [isNSEEQ, orderSecurityId, isSpotPriceSupportedFromMap]);

    // For NSE_FNO orders: prioritize Nifty data from popup subscription when available
    // For NSE_EQ orders: use order's own securityId real-time data when popup is open
    // Otherwise fall back to spot price from global marketDataMap
    const spotPrice = useMemo(() => {
        if (isNSEFNO) {
            // If popup is open and Nifty data is available, use it (more real-time)
            if (
                isUpdateModalOpen &&
                niftyData?.data?.lastTradedPrice !== undefined &&
                niftyData?.data?.lastTradedPrice !== null
            ) {
                return niftyData.data.lastTradedPrice;
            }
            // Otherwise use spot price from global marketDataMap (IDX_I:13)
            return spotPriceFromMap;
        }

        if (isNSEEQ) {
            // If popup is open and order's securityId data is available, use it (real-time)
            if (
                isUpdateModalOpen &&
                orderSecurityData?.data?.lastTradedPrice !== undefined &&
                orderSecurityData?.data?.lastTradedPrice !== null
            ) {
                return orderSecurityData.data.lastTradedPrice;
            }
            // Otherwise use spot price from global marketDataMap (if available)
            return spotPriceFromMap;
        }

        // For other orders, use spot price from map
        return spotPriceFromMap;
    }, [
        isNSEFNO,
        isNSEEQ,
        isUpdateModalOpen,
        niftyData?.data?.lastTradedPrice,
        orderSecurityData?.data?.lastTradedPrice,
        spotPriceFromMap,
    ]);

    const isSpotPriceLoading = useMemo(() => {
        if (isNSEFNO) {
            // If popup is open, check Nifty connection status
            if (isUpdateModalOpen) {
                return (
                    isNiftyConnected &&
                    (niftyData?.data?.lastTradedPrice === undefined ||
                        niftyData?.data?.lastTradedPrice === null)
                );
            }
            // If popup is closed, use loading state from global marketDataMap
            return isSpotPriceLoadingFromMap;
        }

        if (isNSEEQ) {
            // If popup is open, check order security connection status
            if (isUpdateModalOpen) {
                return (
                    isOrderSecurityConnected &&
                    (orderSecurityData?.data?.lastTradedPrice === undefined ||
                        orderSecurityData?.data?.lastTradedPrice === null)
                );
            }
            // If popup is closed, use loading state from global marketDataMap
            return isSpotPriceLoadingFromMap;
        }

        return isSpotPriceLoadingFromMap;
    }, [
        isNSEFNO,
        isNSEEQ,
        isUpdateModalOpen,
        isNiftyConnected,
        niftyData?.data?.lastTradedPrice,
        isOrderSecurityConnected,
        orderSecurityData?.data?.lastTradedPrice,
        isSpotPriceLoadingFromMap,
    ]);

    // Connect and subscribe to Nifty when modal opens
    useEffect(() => {
        if (isUpdateModalOpen && primaryInstrument?.symbol) {
            let subscribeTimer: NodeJS.Timeout | null = null;

            // Small delay to ensure hook is ready
            const connectTimer = setTimeout(() => {
                connectNifty();
                subscribeTimer = setTimeout(() => {
                    subscribeNifty();
                }, 500);
            }, 100);

            return () => {
                clearTimeout(connectTimer);
                if (subscribeTimer) {
                    clearTimeout(subscribeTimer);
                }
                // Cleanup: unsubscribe and disconnect when modal closes
                unsubscribeNifty();
                disconnectNifty();
            };
        }
    }, [
        isUpdateModalOpen,
        primaryInstrument?.symbol,
        connectNifty,
        subscribeNifty,
        unsubscribeNifty,
        disconnectNifty,
    ]);

    // Connect and subscribe to order's own securityId for NSE_EQ orders when modal opens
    useEffect(() => {
        if (isUpdateModalOpen && isNSEEQ && orderSecurityId) {
            let subscribeTimer: NodeJS.Timeout | null = null;

            // Small delay to ensure hook is ready
            const connectTimer = setTimeout(() => {
                connectOrderSecurity();
                subscribeTimer = setTimeout(() => {
                    subscribeOrderSecurity();
                }, 500);
            }, 100);

            return () => {
                clearTimeout(connectTimer);
                if (subscribeTimer) {
                    clearTimeout(subscribeTimer);
                }
                // Cleanup: unsubscribe and disconnect when modal closes
                unsubscribeOrderSecurity();
                disconnectOrderSecurity();
            };
        }
    }, [
        isUpdateModalOpen,
        isNSEEQ,
        orderSecurityId,
        connectOrderSecurity,
        subscribeOrderSecurity,
        unsubscribeOrderSecurity,
        disconnectOrderSecurity,
    ]);

    const handleUpdateClick = () => {
        // Initialize form with database values if available, otherwise empty
        const s1Value =
            order.s1_sp_data !== null && order.s1_sp_data !== undefined
                ? String(order.s1_sp_data)
                : '';
        const s2Value =
            order.s2_sp_data !== null && order.s2_sp_data !== undefined
                ? String(order.s2_sp_data)
                : '';
        const s2Enabled = order.is_s2 === true;

        setSwing1(s1Value);
        setSwing2(s2Value);
        setIsS2(s2Enabled);
        setSaveError(null);
        setSaveSuccess(false);
        setIsUpdateModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsUpdateModalOpen(false);
        setSwing1('');
        setSwing2('');
        setIsS2(false);
        setSaveError(null);
        setSaveSuccess(false);
    };

    const handleSave = async () => {
        setIsSaving(true);
        setSaveError(null);
        setSaveSuccess(false);

        try {
            // Validate numeric inputs
            let s1Value: number | null = null;
            let s2Value: number | null = null;

            if (swing1.trim() !== '') {
                const parsed = parseFloat(swing1);
                if (isNaN(parsed)) {
                    throw new Error('Swing 1 must be a valid number');
                }
                s1Value = parsed;
            }

            if (swing2.trim() !== '' && isS2) {
                const parsed = parseFloat(swing2);
                if (isNaN(parsed)) {
                    throw new Error('Swing 2 must be a valid number');
                }
                s2Value = parsed;
            }

            const response = await apiFetch(`/api/v1/orders/${order.orderId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    s1_sp_data: s1Value,
                    s2_sp_data: s2Value,
                    is_s2: isS2,
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(
                    errorData.message ||
                    `HTTP ${response.status}: Failed to update order`,
                );
            }

            setSaveSuccess(true);
            // Close modal after a short delay to show success message
            setTimeout(() => {
                handleCloseModal();
                // Trigger refetch to show updated data
                if (onUpdate) {
                    onUpdate();
                }
            }, 1000);
        } catch (error: any) {
            setSaveError(error.message || 'Failed to save swing data');
        } finally {
            setIsSaving(false);
        }
    };

    const handleStopComparingClick = (swing: 's1' | 's2') => {
        setStopComparingSwing(swing);
        setIsStopComparingDialogOpen(true);
    };

    const handleStopComparingConfirm = async () => {
        setIsStopping(true);
        try {
            const response = await apiFetch(
                `/api/v1/orders/${order.orderId}/stop-comparing`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                },
            );

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(
                    errorData.message ||
                    `HTTP ${response.status}: Failed to stop comparing`,
                );
            }

            // Close dialog and refresh orders
            setIsStopComparingDialogOpen(false);
            setStopComparingSwing(null);

            // Trigger refetch to show updated data
            if (onUpdate) {
                onUpdate();
            }
        } catch (error: any) {
            console.error('Error stopping comparison:', error);
            alert(error.message || 'Failed to stop comparing');
        } finally {
            setIsStopping(false);
        }
    };

    const handleStopComparingCancel = () => {
        setIsStopComparingDialogOpen(false);
        setStopComparingSwing(null);
    };

    const handleDeleteSwingClick = (swingType: 's1' | 's2') => {
        setDeleteSwingType(swingType);
        setIsDeleteSwingDialogOpen(true);
    };

    const handleDeleteSwingConfirm = async () => {
        if (!deleteSwingType) return;

        setIsDeleting(true);
        try {
            const response = await apiFetch(
                `/api/v1/orders/${order.orderId}/swing/${deleteSwingType}/delete`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                },
            );

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(
                    errorData.message ||
                    `HTTP ${response.status}: Failed to delete swing`,
                );
            }

            // Close dialog and modal
            setIsDeleteSwingDialogOpen(false);
            setDeleteSwingType(null);
            handleCloseModal();

            // Trigger refetch to show updated data
            if (onUpdate) {
                onUpdate();
            }
        } catch (error: any) {
            console.error('Error deleting swing:', error);
            alert(error.message || 'Failed to delete swing');
        } finally {
            setIsDeleting(false);
        }
    };

    const handleDeleteSwingCancel = () => {
        setIsDeleteSwingDialogOpen(false);
        setDeleteSwingType(null);
    };

    const statusColorValue = getStatusColorValue(orderStatus);
    const showNewTag = isLatest && !isCancelled;

    return (
        <>
            <div
                className="card position-card"
                style={{
                    borderLeft: `4px solid ${statusColorValue}80`,
                    position: 'relative',
                    opacity: isCancelled ? 0.75 : 1,
                    transition: 'opacity 0.2s ease',
                }}
            >
                {showNewTag && (
                    <span
                        style={{
                            position: 'absolute',
                            top: '0',
                            right: '0',
                            fontSize: '0.55rem',
                            fontWeight: '700',
                            color: '#ffffff',
                            backgroundColor: '#10b981',
                            padding: '2px 6px',
                            borderRadius: '0 8px 0 8px',
                            textTransform: 'uppercase',
                            letterSpacing: '0.3px',
                            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
                            zIndex: 10,
                            lineHeight: '1.2',
                        }}
                    >
                        New
                    </span>
                )}
                <div className="card-header">
                    <h3>{tradingSymbol}</h3>
                </div>
                <div className="card-content">
                    <div className="position-details">
                        {/* 2x2 Grid Layout: Type, Status, Quantity, Buy Price */}
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr',
                                gap: '12px',
                                marginBottom: '16px',
                            }}
                        >
                            {/* Row 1, Col 1: Type */}
                            <div className="position-detail-row">
                                <span className="detail-label">Type:</span>
                                <span className="detail-value">
                                    {orderType}
                                </span>
                            </div>
                            {/* Row 1, Col 2: Status */}
                            <div
                                className="position-detail-row"
                                style={{
                                    borderLeft: '1px solid #1e293b',
                                    paddingLeft: '12px',
                                }}
                            >
                                <span className="detail-label">Status:</span>
                                <span
                                    className={`detail-value ${statusColorClass}`}
                                >
                                    {orderStatus}
                                </span>
                            </div>
                            {/* Row 2, Col 1: Quantity */}
                            <div className="position-detail-row">
                                <span className="detail-label">Quantity:</span>
                                <span className="detail-value">{quantity}</span>
                            </div>
                            {/* Row 2, Col 2: Buy Price */}
                            <div
                                className="position-detail-row"
                                style={{
                                    borderLeft: '1px solid #1e293b',
                                    paddingLeft: '12px',
                                }}
                            >
                                <span className="detail-label">Buy Price:</span>
                                <span className="detail-value">
                                    {formatCurrency(price)}
                                </span>
                            </div>
                        </div>

                        {/* Live Price - Centered */}
                        {instrumentConfig &&
                            (() => {
                                // Get market data from map for this instrument
                                const instrumentKey = `${instrumentConfig.exchangeSegment}:${instrumentConfig.securityId}`;
                                const marketDataFromMap =
                                    marketDataMap.get(instrumentKey);

                                // Use market data from map if available, otherwise fall back to orderMarketData prop
                                const displayMarketData =
                                    marketDataFromMap || orderMarketData;
                                const isConnected = marketDataFromMap
                                    ? isOrderConnected
                                    : isOrderConnected && !!orderMarketData;
                                const hasPrice =
                                    displayMarketData?.data?.lastTradedPrice !==
                                    undefined &&
                                    displayMarketData?.data?.lastTradedPrice !==
                                    null;
                                const livePrice = hasPrice
                                    ? displayMarketData.data.lastTradedPrice
                                    : null;

                                return (
                                    <div
                                        className="position-detail-row"
                                        style={{
                                            padding: '12px 16px',
                                            marginBottom: '16px',
                                            backgroundColor: '#0a0e27',
                                            borderRadius: '8px',
                                            border: '1px solid #1e293b',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            fontFamily:
                                                '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '8px',
                                            }}
                                        >
                                            <span
                                                className="detail-label"
                                                style={{
                                                    fontSize: '11px',
                                                    fontWeight: '600',
                                                    color: '#64748b',
                                                    textTransform: 'uppercase',
                                                    letterSpacing: '0.5px',
                                                }}
                                            >
                                                Live Price
                                            </span>
                                            {!isConnected && (
                                                <span
                                                    style={{
                                                        width: '5px',
                                                        height: '5px',
                                                        borderRadius: '50%',
                                                        backgroundColor:
                                                            '#3b82f6',
                                                        animation:
                                                            'pulse 1.5s ease-in-out infinite',
                                                    }}
                                                ></span>
                                            )}
                                            {isConnected && hasPrice && (
                                                <span
                                                    style={{
                                                        width: '5px',
                                                        height: '5px',
                                                        borderRadius: '50%',
                                                        backgroundColor:
                                                            '#10b981',
                                                        boxShadow:
                                                            '0 0 3px rgba(16, 185, 129, 0.6)',
                                                    }}
                                                ></span>
                                            )}
                                        </div>
                                        <span
                                            className="detail-value"
                                            style={{
                                                fontSize: '18px',
                                                fontWeight: '600',
                                                color: hasPrice
                                                    ? livePrice >= price
                                                        ? '#10b981'
                                                        : '#ef4444'
                                                    : '#64748b',
                                                fontFamily:
                                                    '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                                letterSpacing: '-0.3px',
                                            }}
                                        >
                                            {hasPrice
                                                ? formatCurrency(livePrice)
                                                : isConnected
                                                    ? '—'
                                                    : 'Connecting...'}
                                        </span>
                                    </div>
                                );
                            })()}

                        {/* Swing Values - Below Live Price */}
                        <div
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '12px',
                                marginBottom: '16px',
                            }}
                        >
                            {/* Swing 1 */}
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '12px',
                                    padding: '8px 12px',
                                    backgroundColor: '#0a0e27',
                                    borderRadius: '6px',
                                    border: '1px solid #1e293b',
                                }}
                            >
                                <span
                                    style={{
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        color: '#64748b',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.5px',
                                        minWidth: '40px',
                                    }}
                                >
                                    Swing 1:
                                </span>
                                <span
                                    style={{
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color:
                                            order.s1_sp_data !== null &&
                                                order.s1_sp_data !== undefined
                                                ? '#10b981'
                                                : '#64748b',
                                        fontFamily:
                                            '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                        flex: 1,
                                    }}
                                >
                                    {order.s1_sp_data !== null &&
                                        order.s1_sp_data !== undefined
                                        ? formatCurrency(
                                            Number(order.s1_sp_data),
                                        )
                                        : '—'}
                                </span>
                                {/* Comparing Indicator for Swing 1 */}
                                {order.isComparingS1 && (
                                    <div
                                        onClick={() =>
                                            handleStopComparingClick('s1')
                                        }
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            padding: '4px 8px',
                                            backgroundColor: '#1e3a8a',
                                            borderRadius: '4px',
                                            border: '1px solid #3b82f6',
                                            animation:
                                                'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s ease',
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.backgroundColor =
                                                '#1e40af';
                                            e.currentTarget.style.borderColor =
                                                '#60a5fa';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.backgroundColor =
                                                '#1e3a8a';
                                            e.currentTarget.style.borderColor =
                                                '#3b82f6';
                                        }}
                                        title="Click to stop comparing Swing 1"
                                    >
                                        <div
                                            style={{
                                                width: '6px',
                                                height: '6px',
                                                borderRadius: '50%',
                                                backgroundColor: '#60a5fa',
                                                animation:
                                                    'pulse 1.5s ease-in-out infinite',
                                            }}
                                        />
                                        <span
                                            style={{
                                                fontSize: '9px',
                                                fontWeight: '600',
                                                color: '#93c5fd',
                                                textTransform: 'uppercase',
                                                letterSpacing: '0.5px',
                                            }}
                                        >
                                            Comparing
                                        </span>
                                    </div>
                                )}
                                {/* TP1 Hit Checkbox */}
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '18px',
                                        height: '18px',
                                        borderRadius: '4px',
                                        border: order.is_tp1_hit
                                            ? '2px solid #10b981'
                                            : '2px solid #1e293b',
                                        backgroundColor: order.is_tp1_hit
                                            ? '#10b981'
                                            : 'transparent',
                                        cursor: 'default',
                                    }}
                                    title={
                                        order.is_tp1_hit
                                            ? 'TP1 Hit'
                                            : 'TP1 Not Hit'
                                    }
                                >
                                    {order.is_tp1_hit && (
                                        <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 12 12"
                                            fill="none"
                                            xmlns="http://www.w3.org/2000/svg"
                                        >
                                            <path
                                                d="M10 3L4.5 8.5L2 6"
                                                stroke="#ffffff"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </svg>
                                    )}
                                </div>
                            </div>

                            {/* Swing 2 */}
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '12px',
                                    padding: '8px 12px',
                                    backgroundColor: '#0a0e27',
                                    borderRadius: '6px',
                                    border: '1px solid #1e293b',
                                }}
                            >
                                <span
                                    style={{
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        color: '#64748b',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.5px',
                                        minWidth: '40px',
                                    }}
                                >
                                    Swing 2:
                                </span>
                                <span
                                    style={{
                                        fontSize: '14px',
                                        fontWeight: '600',
                                        color:
                                            order.is_s2 &&
                                                order.s2_sp_data !== null &&
                                                order.s2_sp_data !== undefined
                                                ? '#3b82f6'
                                                : '#64748b',
                                        fontFamily:
                                            '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                        flex: 1,
                                    }}
                                >
                                    {order.is_s2 &&
                                        order.s2_sp_data !== null &&
                                        order.s2_sp_data !== undefined
                                        ? formatCurrency(
                                            Number(order.s2_sp_data),
                                        )
                                        : '—'}
                                </span>
                                {/* Comparing Indicator for Swing 2 */}
                                {order.isComparingS2 && (
                                    <div
                                        onClick={() =>
                                            handleStopComparingClick('s2')
                                        }
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '4px',
                                            padding: '4px 8px',
                                            backgroundColor: '#1e3a8a',
                                            borderRadius: '4px',
                                            border: '1px solid #3b82f6',
                                            animation:
                                                'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s ease',
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.backgroundColor =
                                                '#1e40af';
                                            e.currentTarget.style.borderColor =
                                                '#60a5fa';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.backgroundColor =
                                                '#1e3a8a';
                                            e.currentTarget.style.borderColor =
                                                '#3b82f6';
                                        }}
                                        title="Click to stop comparing Swing 2"
                                    >
                                        <div
                                            style={{
                                                width: '6px',
                                                height: '6px',
                                                borderRadius: '50%',
                                                backgroundColor: '#60a5fa',
                                                animation:
                                                    'pulse 1.5s ease-in-out infinite',
                                            }}
                                        />
                                        <span
                                            style={{
                                                fontSize: '9px',
                                                fontWeight: '600',
                                                color: '#93c5fd',
                                                textTransform: 'uppercase',
                                                letterSpacing: '0.5px',
                                            }}
                                        >
                                            Comparing
                                        </span>
                                    </div>
                                )}
                                {/* TP2 Hit Checkbox */}
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '18px',
                                        height: '18px',
                                        borderRadius: '4px',
                                        border: order.is_tp2_hit
                                            ? '2px solid #3b82f6'
                                            : '2px solid #1e293b',
                                        backgroundColor: order.is_tp2_hit
                                            ? '#3b82f6'
                                            : 'transparent',
                                        cursor: 'default',
                                    }}
                                    title={
                                        order.is_tp2_hit
                                            ? 'TP2 Hit'
                                            : 'TP2 Not Hit'
                                    }
                                >
                                    {order.is_tp2_hit && (
                                        <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 12 12"
                                            fill="none"
                                            xmlns="http://www.w3.org/2000/svg"
                                        >
                                            <path
                                                d="M10 3L4.5 8.5L2 6"
                                                stroke="#ffffff"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </svg>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Update Button Row */}
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginTop: '16px',
                            paddingTop: '16px',
                            borderTop: '1px solid #1e293b',
                        }}
                    >
                        {order.exchangeSegment && (
                            <span
                                style={{
                                    fontSize: '0.75rem',
                                    fontWeight: '500',
                                    color: getExchangeSegmentColor(
                                        order.exchangeSegment,
                                    ),
                                    backgroundColor: `${getExchangeSegmentColor(order.exchangeSegment)}15`,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: `1px solid ${getExchangeSegmentColor(order.exchangeSegment)}40`,
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.5px',
                                }}
                            >
                                {formatExchangeSegment(order.exchangeSegment)}
                            </span>
                        )}
                        <button
                            className="update-button"
                            onClick={handleUpdateClick}
                            disabled={isCancelled}
                            style={{
                                padding: '8px 16px',
                                fontSize: '14px',
                                fontWeight: '600',
                                opacity: isCancelled ? 0.5 : 1,
                                cursor: isCancelled ? 'not-allowed' : 'pointer',
                            }}
                            title={
                                isCancelled
                                    ? 'Cannot update cancelled order'
                                    : 'Update order'
                            }
                        >
                            Update
                        </button>
                    </div>
                </div>
            </div>

            {/* Update Modal */}
            {isUpdateModalOpen && (
                <div
                    className="update-modal-overlay"
                    onClick={handleCloseModal}
                >
                    <div
                        className="update-modal swing-modal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="update-modal-header">
                            <h2>{tradingSymbol}</h2>
                            <button
                                onClick={handleCloseModal}
                                className="update-modal-close"
                                title="Close"
                            >
                                ✕
                            </button>
                        </div>
                        <div className="update-modal-content swing-modal-content">
                            <div className="swing-order-id">
                                <span className="swing-order-id-label">
                                    Order ID:
                                </span>
                                <span className="swing-order-id-value">
                                    {order.orderId}
                                </span>
                            </div>

                            {/* Spot Price Display - Stock Market Style */}
                            <div
                                className="spot-price-display"
                                style={{
                                    padding: '12px 16px',
                                    marginBottom: '20px',
                                    backgroundColor: '#0a0e27',
                                    borderRadius: '6px',
                                    border: '1px solid #1e293b',
                                    fontFamily:
                                        '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                    }}
                                >
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <span
                                            style={{
                                                fontSize: '10px',
                                                fontWeight: '600',
                                                color: '#64748b',
                                                textTransform: 'uppercase',
                                                letterSpacing: '0.5px',
                                            }}
                                        >
                                            Spot
                                        </span>
                                        {isSpotPriceLoading && (
                                            <span
                                                style={{
                                                    width: '5px',
                                                    height: '5px',
                                                    borderRadius: '50%',
                                                    backgroundColor: '#3b82f6',
                                                    animation:
                                                        'pulse 1.5s ease-in-out infinite',
                                                }}
                                            ></span>
                                        )}
                                        {!isSpotPriceLoading &&
                                            spotPrice !== null &&
                                            spotPrice !== undefined &&
                                            isSpotPriceSupported && (
                                                <span
                                                    style={{
                                                        width: '5px',
                                                        height: '5px',
                                                        borderRadius: '50%',
                                                        backgroundColor:
                                                            '#10b981',
                                                        boxShadow:
                                                            '0 0 3px rgba(16, 185, 129, 0.6)',
                                                    }}
                                                ></span>
                                            )}
                                    </div>
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontSize: '20px',
                                                fontWeight: '600',
                                                color:
                                                    spotPrice !== null &&
                                                        spotPrice !== undefined &&
                                                        isSpotPriceSupported
                                                        ? '#10b981'
                                                        : '#64748b',
                                                lineHeight: '1',
                                                fontFamily:
                                                    '"SF Mono", "Monaco", "Inconsolata", "Roboto Mono", monospace',
                                                letterSpacing: '-0.3px',
                                            }}
                                        >
                                            {!isSpotPriceSupported
                                                ? '—'
                                                : spotPrice !== null &&
                                                    spotPrice !== undefined
                                                    ? formatCurrency(spotPrice)
                                                    : '—'}
                                        </div>
                                        {spotPrice !== null &&
                                            spotPrice !== undefined &&
                                            isSpotPriceSupported && (
                                                <span
                                                    style={{
                                                        fontSize: '8px',
                                                        color: '#64748b',
                                                        fontWeight: '500',
                                                        letterSpacing: '0.3px',
                                                    }}
                                                >
                                                    LTP
                                                </span>
                                            )}
                                    </div>
                                </div>
                            </div>

                            <div className="swing-inputs">
                                <div className="swing-input-group">
                                    <div
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            marginBottom: '8px',
                                        }}
                                    >
                                        <label
                                            htmlFor="swing1"
                                            className="swing-label"
                                        >
                                            Swing 1
                                        </label>
                                        {order.s1_sp_data !== null &&
                                            order.s1_sp_data !== undefined && (
                                                <button
                                                    onClick={() =>
                                                        handleDeleteSwingClick(
                                                            's1',
                                                        )
                                                    }
                                                    style={{
                                                        background: 'none',
                                                        border: 'none',
                                                        cursor: 'pointer',
                                                        padding: '4px 8px',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        color: '#dc2626',
                                                        fontSize: '16px',
                                                        fontWeight: '600',
                                                        transition: 'all 0.2s',
                                                        filter: 'none',
                                                    }}
                                                    onMouseEnter={(e) => {
                                                        e.currentTarget.style.color =
                                                            '#b91c1c';
                                                        e.currentTarget.style.transform =
                                                            'scale(1.1)';
                                                    }}
                                                    onMouseLeave={(e) => {
                                                        e.currentTarget.style.color =
                                                            '#dc2626';
                                                        e.currentTarget.style.transform =
                                                            'scale(1)';
                                                    }}
                                                    title="Delete Swing 1"
                                                >
                                                    🗑️
                                                </button>
                                            )}
                                    </div>
                                    <input
                                        id="swing1"
                                        type="number"
                                        step="0.0001"
                                        className="swing-input"
                                        value={swing1}
                                        onChange={(e) =>
                                            setSwing1(e.target.value)
                                        }
                                        placeholder="Enter Swing 1 value"
                                    />
                                </div>

                                <div className="swing-input-group">
                                    <div className="swing-label-row">
                                        <div
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                width: '100%',
                                            }}
                                        >
                                            <label
                                                htmlFor="swing2"
                                                className="swing-label"
                                            >
                                                Swing 2
                                            </label>
                                            {order.s2_sp_data !== null &&
                                                order.s2_sp_data !==
                                                undefined && (
                                                    <button
                                                        onClick={() =>
                                                            handleDeleteSwingClick(
                                                                's2',
                                                            )
                                                        }
                                                        style={{
                                                            background: 'none',
                                                            border: 'none',
                                                            cursor: 'pointer',
                                                            padding: '4px 8px',
                                                            display: 'flex',
                                                            alignItems:
                                                                'center',
                                                            color: '#dc2626',
                                                            fontSize: '16px',
                                                            fontWeight: '600',
                                                            transition:
                                                                'all 0.2s',
                                                            filter: 'none',
                                                        }}
                                                        onMouseEnter={(e) => {
                                                            e.currentTarget.style.color =
                                                                '#b91c1c';
                                                            e.currentTarget.style.transform =
                                                                'scale(1.1)';
                                                        }}
                                                        onMouseLeave={(e) => {
                                                            e.currentTarget.style.color =
                                                                '#dc2626';
                                                            e.currentTarget.style.transform =
                                                                'scale(1)';
                                                        }}
                                                        title="Delete Swing 2"
                                                    >
                                                        🗑️
                                                    </button>
                                                )}
                                        </div>
                                        <label className="swing-checkbox-label">
                                            <input
                                                type="checkbox"
                                                checked={isS2}
                                                onChange={(e) => {
                                                    const checked =
                                                        e.target.checked;
                                                    setIsS2(checked);
                                                    // Clear swing2 value when unchecked
                                                    if (!checked) {
                                                        setSwing2('');
                                                    }
                                                }}
                                                className="swing-checkbox"
                                            />
                                            <span className="swing-checkbox-text">
                                                Enable S2
                                            </span>
                                        </label>
                                    </div>
                                    <input
                                        id="swing2"
                                        type="number"
                                        step="0.0001"
                                        className="swing-input"
                                        value={swing2}
                                        onChange={(e) =>
                                            setSwing2(e.target.value)
                                        }
                                        placeholder="Enter Swing 2 value"
                                        disabled={!isS2}
                                    />
                                </div>
                            </div>

                            {saveError && (
                                <div className="swing-error-message">
                                    {saveError}
                                </div>
                            )}

                            {saveSuccess && (
                                <div className="swing-success-message">
                                    ✓ Saved successfully!
                                </div>
                            )}

                            <div className="update-modal-actions swing-actions">
                                <button
                                    className="update-modal-button cancel-button"
                                    onClick={handleCloseModal}
                                    disabled={isSaving}
                                >
                                    Cancel
                                </button>
                                <button
                                    className="update-modal-button primary-button save-button"
                                    onClick={handleSave}
                                    disabled={isSaving}
                                >
                                    {isSaving ? (
                                        <>
                                            <CustomLoader size="sm" color="var(--primary-color)" />
                                            <span>Saving...</span>
                                        </>
                                    ) : (
                                        'Save'
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Stop Comparing Confirmation Dialog */}
            <ConfirmationDialog
                isOpen={isStopComparingDialogOpen}
                title="Stop Comparing"
                message={
                    stopComparingSwing === 's1'
                        ? `Are you sure you want to stop comparing Swing 1 for order ${order.orderId}? This will stop monitoring for TP1 hit.`
                        : `Are you sure you want to stop comparing Swing 2 for order ${order.orderId}? This will stop monitoring for TP2 hit.`
                }
                confirmText="Stop Comparing"
                cancelText="Cancel"
                onConfirm={handleStopComparingConfirm}
                onCancel={handleStopComparingCancel}
                type="warning"
            />

            {/* Delete Swing Confirmation Dialog */}
            <ConfirmationDialog
                isOpen={isDeleteSwingDialogOpen}
                title="Delete Swing"
                message={
                    deleteSwingType === 's1'
                        ? `Are you sure you want to delete Swing 1 for order ${order.orderId}? This will remove the swing value and reset TP1 hit status.`
                        : `Are you sure you want to delete Swing 2 for order ${order.orderId}? This will remove the swing value and reset TP2 hit status.`
                }
                confirmText="Delete"
                cancelText="Cancel"
                onConfirm={handleDeleteSwingConfirm}
                onCancel={handleDeleteSwingCancel}
                type="danger"
                isLoading={isDeleting}
            />
        </>
    );
}
