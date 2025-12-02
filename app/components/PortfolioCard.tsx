'use client';

import { useState, useEffect } from 'react';
import { usePortfolioData } from '../hooks/usePortfolioData';

export default function PortfolioCard() {
    const {
        portfolio,
        isLoading,
        error,
        formatCurrency,
        formatPercentage,
        refetch,
    } = usePortfolioData();

    // Initialize lastUpdated as null to avoid hydration mismatch
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const [isMounted, setIsMounted] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [showPnl, setShowPnl] = useState(false); // Toggle to show/hide P&L values (default: hidden)

    // Set mounted flag only on client side
    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Debug: Log when component mounts (client-side only)
    useEffect(() => {
        if (isMounted) {
            console.log('🎨 [PortfolioCard] Component mounted');
            console.log('🎨 [PortfolioCard] Initial state:', {
                isLoading,
                error,
                hasPortfolio: !!portfolio,
            });
        }

        return () => {
            if (isMounted) {
                console.log('🎨 [PortfolioCard] Component unmounting');
            }
        };
    }, [isMounted, isLoading, error, portfolio]);

    // Update last updated timestamp when portfolio data changes (client-side only)
    useEffect(() => {
        if (isMounted && portfolio && !isLoading) {
            setLastUpdated(new Date());
        }
    }, [isMounted, portfolio, isLoading]);

    const totalValue = portfolio?.totalValue || 0;
    const positionsCount = portfolio?.positionsCount || 0;
    const positions = portfolio?.positions || [];

    // Calculate total P&L from realizedProfit of all positions
    const totalPnl = positions.reduce((sum, position) => {
        const realizedProfit = position.realizedProfit || position.pnl || 0;
        return sum + realizedProfit;
    }, 0);

    // Calculate total cost for percentage calculation
    const totalCost = positions.reduce((sum, position) => {
        const costPrice =
            position.costPrice || position.buyAvg || position.averagePrice || 0;
        const quantity = position.quantity || 0;
        return sum + costPrice * quantity;
    }, 0);

    // Calculate P&L percentage
    const totalPnlPercentage = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;

    const pnlClass = totalPnl >= 0 ? 'positive' : 'negative';

    const handleRefresh = () => {
        refetch();
    };

    const handleViewDetails = () => {
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
    };

    return (
        <>
            <div className="card portfolio-card">
                <div className="card-header">
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                        }}
                    >
                        <h2>Portfolio</h2>
                        <span className="card-icon">💼</span>
                    </div>
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        {isMounted && lastUpdated && !isLoading && (
                            <span
                                style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--text-tertiary)',
                                    fontStyle: 'italic',
                                }}
                            >
                                Updated:{' '}
                                {lastUpdated.toLocaleTimeString('en-IN', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                })}
                            </span>
                        )}
                        <button
                            onClick={handleRefresh}
                            disabled={isLoading}
                            style={{
                                padding: '8px',
                                background: isLoading
                                    ? 'var(--bg-tertiary)'
                                    : 'var(--primary-color)',
                                color: 'white',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: isLoading ? 'not-allowed' : 'pointer',
                                fontSize: '1rem',
                                fontWeight: 500,
                                opacity: isLoading ? 0.6 : 1,
                                transition: 'all 0.2s',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minWidth: '36px',
                                height: '36px',
                            }}
                            title="Refresh portfolio positions data"
                        >
                            {isLoading ? '⏳' : '🔄'}
                        </button>
                        <button
                            onClick={handleViewDetails}
                            disabled={positions.length === 0}
                            style={{
                                padding: '8px 16px',
                                background:
                                    positions.length === 0
                                        ? 'var(--bg-tertiary)'
                                        : 'var(--secondary-color)',
                                color: 'white',
                                border: 'none',
                                borderRadius: '6px',
                                cursor:
                                    positions.length === 0
                                        ? 'not-allowed'
                                        : 'pointer',
                                fontSize: '0.85rem',
                                fontWeight: 500,
                                opacity: positions.length === 0 ? 0.6 : 1,
                                transition: 'all 0.2s',
                            }}
                            title="View complete position details"
                        >
                            👁️ View
                        </button>
                    </div>
                </div>
                <div className="card-content">
                    {isLoading ? (
                        <div className="portfolio-loading">
                            <span>Loading portfolio...</span>
                        </div>
                    ) : error ? (
                        <div className="portfolio-error">
                            <div style={{ marginBottom: '8px' }}>
                                <span>Error: {error}</span>
                            </div>
                            <button
                                onClick={handleRefresh}
                                disabled={isLoading}
                                style={{
                                    padding: '6px 12px',
                                    background: 'var(--primary-color)',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '6px',
                                    cursor: isLoading
                                        ? 'not-allowed'
                                        : 'pointer',
                                    fontSize: '0.85rem',
                                    opacity: isLoading ? 0.6 : 1,
                                }}
                            >
                                {isLoading ? 'Retrying...' : 'Retry'}
                            </button>
                        </div>
                    ) : (
                        <>
                            <div className="portfolio-stats">
                                <div className="stat-item">
                                    <span className="stat-label">
                                        Total Value
                                    </span>
                                    <span className="stat-value">
                                        {formatCurrency(totalValue)}
                                    </span>
                                </div>
                                <div className="stat-item">
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                        }}
                                    >
                                        <span className="stat-label">P&L</span>
                                        <button
                                            onClick={() => setShowPnl(!showPnl)}
                                            className="eye-toggle-btn"
                                            type="button"
                                            aria-label={
                                                showPnl
                                                    ? 'Hide P&L'
                                                    : 'Show P&L'
                                            }
                                            title={
                                                showPnl
                                                    ? 'Hide P&L'
                                                    : 'Show P&L'
                                            }
                                        >
                                            {showPnl ? '👁️' : '👁️‍🗨️'}
                                        </button>
                                    </div>
                                    <span className={`stat-value ${pnlClass}`}>
                                        {showPnl ? (
                                            <>
                                                {totalPnl >= 0 ? '+' : ''}
                                                {formatCurrency(totalPnl)}
                                                <span className="pnl-percentage">
                                                    {' '}
                                                    (
                                                    {formatPercentage(
                                                        totalPnlPercentage,
                                                    )}
                                                    )
                                                </span>
                                            </>
                                        ) : (
                                            '••••••'
                                        )}
                                    </span>
                                </div>
                                <div className="stat-item">
                                    <span className="stat-label">
                                        Positions
                                    </span>
                                    <span className="stat-value">
                                        {positionsCount}
                                    </span>
                                </div>
                            </div>

                            {positions.length === 0 && !isLoading && !error && (
                                <div className="portfolio-empty">
                                    <span>
                                        No open positions. Click "View" to see
                                        details.
                                    </span>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Position Details Modal - Rendered at page level for centering */}
            {isModalOpen && (
                <div
                    className="portfolio-modal-overlay"
                    onClick={handleCloseModal}
                >
                    <div
                        className="portfolio-modal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="portfolio-modal-header">
                            <h2>Complete Position Details</h2>
                            <button
                                onClick={handleCloseModal}
                                className="portfolio-modal-close"
                                title="Close"
                            >
                                ✕
                            </button>
                        </div>
                        <div className="portfolio-modal-content">
                            {positions.length > 0 ? (
                                <div className="portfolio-modal-positions">
                                    {positions.map((position, index) => {
                                        const positionRealizedProfit =
                                            position.realizedProfit !==
                                            undefined
                                                ? position.realizedProfit
                                                : position.pnl || 0;
                                        const exchange =
                                            position.exchange ||
                                            position.exchangeSegment ||
                                            'N/A';
                                        const costPrice =
                                            position.costPrice ||
                                            position.buyAvg ||
                                            position.averagePrice ||
                                            0;
                                        const ltp =
                                            position.lastPrice ||
                                            position.ltp ||
                                            0;
                                        const positionCost =
                                            costPrice *
                                            (position.quantity || 0);
                                        const positionPnlPercentage =
                                            positionCost > 0
                                                ? (positionRealizedProfit /
                                                      positionCost) *
                                                  100
                                                : 0;
                                        const positionPnlClass =
                                            positionRealizedProfit >= 0
                                                ? 'positive'
                                                : 'negative';

                                        return (
                                            <div
                                                key={`modal-${position.securityId || position.symbol}-${index}`}
                                                className="portfolio-modal-position"
                                            >
                                                <div className="modal-position-header">
                                                    <h3>
                                                        {position.symbol ||
                                                            position.tradingsymbol ||
                                                            position.tradingSymbol ||
                                                            'N/A'}
                                                    </h3>
                                                    <span
                                                        className={`modal-position-pnl ${positionPnlClass}`}
                                                    >
                                                        {showPnl ? (
                                                            <>
                                                                {positionRealizedProfit >=
                                                                0
                                                                    ? '+'
                                                                    : ''}
                                                                {formatCurrency(
                                                                    positionRealizedProfit,
                                                                )}
                                                            </>
                                                        ) : (
                                                            '••••••'
                                                        )}
                                                    </span>
                                                </div>
                                                <div className="modal-position-details">
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Security ID:
                                                        </span>
                                                        <span className="detail-value">
                                                            {position.securityId ||
                                                                'N/A'}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Exchange:
                                                        </span>
                                                        <span className="detail-value">
                                                            {exchange}
                                                        </span>
                                                    </div>
                                                    {position.exchangeSegment &&
                                                        position.exchangeSegment !==
                                                            exchange && (
                                                            <div className="modal-detail-row">
                                                                <span className="detail-label">
                                                                    Exchange
                                                                    Segment:
                                                                </span>
                                                                <span className="detail-value">
                                                                    {
                                                                        position.exchangeSegment
                                                                    }
                                                                </span>
                                                            </div>
                                                        )}
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Product Type:
                                                        </span>
                                                        <span className="detail-value">
                                                            {position.productType ||
                                                                'N/A'}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Position Type:
                                                        </span>
                                                        <span className="detail-value">
                                                            {position.positionType ||
                                                                'N/A'}
                                                        </span>
                                                    </div>
                                                    {position.dhanClientId && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Client ID:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.dhanClientId
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Quantity:
                                                        </span>
                                                        <span className="detail-value">
                                                            {position.quantity}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Average Price:
                                                        </span>
                                                        <span className="detail-value">
                                                            {formatCurrency(
                                                                position.averagePrice,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Cost Price:
                                                        </span>
                                                        <span className="detail-value">
                                                            {formatCurrency(
                                                                costPrice,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Last Traded Price
                                                            (LTP):
                                                        </span>
                                                        <span className="detail-value">
                                                            {formatCurrency(
                                                                ltp,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Current Value:
                                                        </span>
                                                        <span className="detail-value">
                                                            {formatCurrency(
                                                                position.currentValue,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            Realized Profit:
                                                        </span>
                                                        <span
                                                            className={`detail-value ${positionPnlClass}`}
                                                        >
                                                            {showPnl ? (
                                                                <>
                                                                    {positionRealizedProfit >=
                                                                    0
                                                                        ? '+'
                                                                        : ''}
                                                                    {formatCurrency(
                                                                        positionRealizedProfit,
                                                                    )}
                                                                </>
                                                            ) : (
                                                                '••••••'
                                                            )}
                                                        </span>
                                                    </div>
                                                    {position.unrealizedProfit !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Unrealized
                                                                Profit:
                                                            </span>
                                                            <span
                                                                className={`detail-value ${position.unrealizedProfit >= 0 ? 'positive' : 'negative'}`}
                                                            >
                                                                {showPnl ? (
                                                                    <>
                                                                        {position.unrealizedProfit >=
                                                                        0
                                                                            ? '+'
                                                                            : ''}
                                                                        {formatCurrency(
                                                                            position.unrealizedProfit,
                                                                        )}
                                                                    </>
                                                                ) : (
                                                                    '••••••'
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    <div className="modal-detail-row">
                                                        <span className="detail-label">
                                                            P&L Percentage:
                                                        </span>
                                                        <span
                                                            className={`detail-value ${positionPnlClass}`}
                                                        >
                                                            {showPnl
                                                                ? formatPercentage(
                                                                      positionPnlPercentage,
                                                                  )
                                                                : '••••'}
                                                        </span>
                                                    </div>
                                                    {position.buyQty !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Buy Quantity:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.buyQty
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.sellQty !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Sell Quantity:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.sellQty
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.netQty !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Net Quantity:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.netQty
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.buyAvg !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Buy Average:
                                                            </span>
                                                            <span className="detail-value">
                                                                {formatCurrency(
                                                                    position.buyAvg,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.sellAvg !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Sell Average:
                                                            </span>
                                                            <span className="detail-value">
                                                                {formatCurrency(
                                                                    position.sellAvg,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.dayBuyQty !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Day Buy Qty:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.dayBuyQty
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.daySellQty !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Day Sell Qty:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.daySellQty
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.dayBuyValue !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Day Buy Value:
                                                            </span>
                                                            <span className="detail-value">
                                                                {formatCurrency(
                                                                    position.dayBuyValue,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.daySellValue !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Day Sell Value:
                                                            </span>
                                                            <span className="detail-value">
                                                                {formatCurrency(
                                                                    position.daySellValue,
                                                                )}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {position.drvExpiryDate &&
                                                        position.drvExpiryDate !==
                                                            '0001-01-01' && (
                                                            <div className="modal-detail-row">
                                                                <span className="detail-label">
                                                                    Expiry Date:
                                                                </span>
                                                                <span className="detail-value">
                                                                    {
                                                                        position.drvExpiryDate
                                                                    }
                                                                </span>
                                                            </div>
                                                        )}
                                                    {position.drvOptionType &&
                                                        position.drvOptionType !==
                                                            'NA' && (
                                                            <div className="modal-detail-row">
                                                                <span className="detail-label">
                                                                    Option Type:
                                                                </span>
                                                                <span className="detail-value">
                                                                    {
                                                                        position.drvOptionType
                                                                    }
                                                                </span>
                                                            </div>
                                                        )}
                                                    {position.drvStrikePrice &&
                                                        position.drvStrikePrice >
                                                            0 && (
                                                            <div className="modal-detail-row">
                                                                <span className="detail-label">
                                                                    Strike
                                                                    Price:
                                                                </span>
                                                                <span className="detail-value">
                                                                    {formatCurrency(
                                                                        position.drvStrikePrice,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        )}
                                                    {position.multiplier !==
                                                        undefined && (
                                                        <div className="modal-detail-row">
                                                            <span className="detail-label">
                                                                Multiplier:
                                                            </span>
                                                            <span className="detail-value">
                                                                {
                                                                    position.multiplier
                                                                }
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="portfolio-modal-empty">
                                    <p>No positions available</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
