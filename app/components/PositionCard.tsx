'use client';

import { useState, useEffect } from 'react';
import { useDhanMarketData } from '../hooks/useDhanMarketData';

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
    [key: string]: any;
}

interface PositionCardProps {
    order: Order;
    formatCurrency: (value: number) => string;
    formatDate: (dateString?: string) => string;
    onUpdate?: () => void;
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

export default function PositionCard({
    order,
    formatCurrency,
    formatDate,
    onUpdate,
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
    
    const tradingSymbol =
        order.tradingsymbol ||
        order.tradingSymbol ||
        order.symbol ||
        'N/A';
    const orderType = order.orderType || 'N/A';
    const quantity = order.quantity || 0;
    const price = order.price || 0;
    const orderStatus = order.orderStatus || 'UNKNOWN';
    const statusColorClass = getOrderStatusColor(orderStatus);

    // Fetch primary instrument (Nifty) configuration
    useEffect(() => {
        const fetchPrimaryInstrument = async () => {
            try {
                const response = await fetch('/api/v1/market/primary-instrument');
                if (response.ok) {
                    const result = await response.json();
                    if (result.success && result.data) {
                        setPrimaryInstrument({
                            symbol: result.data.symbol || 'NIFTY',
                            ExchangeSegment: result.data.ExchangeSegment || 'IDX_I',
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
    }, [isUpdateModalOpen, primaryInstrument?.symbol, connectNifty, subscribeNifty, unsubscribeNifty, disconnectNifty]);

    const handleUpdateClick = () => {
        // Initialize form with empty values
        setSwing1('');
        setSwing2('');
        setIsS2(false);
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

            const response = await fetch(`/api/v1/orders/${order.orderId}`, {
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
                    errorData.message || `HTTP ${response.status}: Failed to update order`,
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

    return (
        <>
            <div className="card position-card">
                <div className="card-header">
                    <h3>{tradingSymbol}</h3>
                </div>
                <div className="card-content">
                    <div className="position-details">
                        <div className="position-detail-row">
                            <span className="detail-label">Quantity:</span>
                            <span className="detail-value">{quantity}</span>
                        </div>
                        <div className="position-detail-row">
                            <span className="detail-label">Buy Price:</span>
                            <span className="detail-value">
                                {formatCurrency(price)}
                            </span>
                        </div>
                        <div className="position-detail-row">
                            <span className="detail-label">Order Type:</span>
                            <span className="detail-value">{orderType}</span>
                        </div>
                        <div className="position-detail-row">
                            <span className="detail-label">Order Status:</span>
                            <span className={`detail-value ${statusColorClass}`}>
                                {orderStatus}
                            </span>
                        </div>
                    </div>
                    <div className="card-action-center">
                        <button
                            className="update-button"
                            onClick={handleUpdateClick}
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
                                <span className="swing-order-id-label">Order ID:</span>
                                <span className="swing-order-id-value">{order.orderId}</span>
                            </div>
                            
                            {/* Nifty Market Data Display */}
                            {primaryInstrument && (
                                <div className="nifty-display" style={{
                                    padding: '12px',
                                    marginBottom: '16px',
                                    backgroundColor: '#f5f5f5',
                                    borderRadius: '6px',
                                    border: '1px solid #e0e0e0',
                                }}>
                                    <div style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                    }}>
                                        <div>
                                            <span style={{
                                                fontSize: '14px',
                                                fontWeight: '600',
                                                color: '#333',
                                            }}>
                                                {primaryInstrument.symbol}
                                            </span>
                                            {!isNiftyConnected && (
                                                <span style={{
                                                    fontSize: '12px',
                                                    color: '#999',
                                                    marginLeft: '8px',
                                                }}>
                                                    (Connecting...)
                                                </span>
                                            )}
                                        </div>
                                        <div style={{
                                            fontSize: '18px',
                                            fontWeight: '700',
                                            color: '#2563eb',
                                        }}>
                                            {niftyData?.data?.lastTradedPrice
                                                ? formatCurrency(niftyData.data.lastTradedPrice)
                                                : '--'}
                                        </div>
                                    </div>
                                </div>
                            )}
                            
                            <div className="swing-inputs">
                                <div className="swing-input-group">
                                    <label htmlFor="swing1" className="swing-label">
                                        Swing 1
                                    </label>
                                    <input
                                        id="swing1"
                                        type="number"
                                        step="0.0001"
                                        className="swing-input"
                                        value={swing1}
                                        onChange={(e) => setSwing1(e.target.value)}
                                        placeholder="Enter Swing 1 value"
                                    />
                                </div>
                                
                                <div className="swing-input-group">
                                    <div className="swing-label-row">
                                        <label htmlFor="swing2" className="swing-label">
                                            Swing 2
                                        </label>
                                        <label className="swing-checkbox-label">
                                            <input
                                                type="checkbox"
                                                checked={isS2}
                                                onChange={(e) => {
                                                    const checked = e.target.checked;
                                                    setIsS2(checked);
                                                    // Clear swing2 value when unchecked
                                                    if (!checked) {
                                                        setSwing2('');
                                                    }
                                                }}
                                                className="swing-checkbox"
                                            />
                                            <span className="swing-checkbox-text">Enable S2</span>
                                        </label>
                                    </div>
                                    <input
                                        id="swing2"
                                        type="number"
                                        step="0.0001"
                                        className="swing-input"
                                        value={swing2}
                                        onChange={(e) => setSwing2(e.target.value)}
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
                                        <span className="button-spinner"></span>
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
        </>
    );
}

