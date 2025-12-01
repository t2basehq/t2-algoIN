'use client';

import { usePortfolioData } from '../hooks/usePortfolioData';

export default function PortfolioCard() {
  const { portfolio, isLoading, error, formatCurrency, formatPercentage } = usePortfolioData();

  const totalValue = portfolio?.totalValue || 0;
  const totalPnl = portfolio?.totalPnl || 0;
  const totalPnlPercentage = portfolio?.totalPnlPercentage || 0;
  const positionsCount = portfolio?.positionsCount || 0;
  const positions = portfolio?.positions || [];

  const pnlClass = totalPnl >= 0 ? 'positive' : 'negative';

  return (
    <div className="card portfolio-card">
      <div className="card-header">
        <h2>Portfolio</h2>
        <span className="card-icon">💼</span>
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
              onClick={() => window.location.reload()}
              style={{
                padding: '6px 12px',
                background: 'var(--primary-color)',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="portfolio-stats">
              <div className="stat-item">
                <span className="stat-label">Total Value</span>
                <span className="stat-value">{formatCurrency(totalValue)}</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">P&L</span>
                <span className={`stat-value ${pnlClass}`}>
                  {totalPnl >= 0 ? '+' : ''}{formatCurrency(totalPnl)}
                  <span className="pnl-percentage"> ({formatPercentage(totalPnlPercentage)})</span>
                </span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Positions</span>
                <span className="stat-value">{positionsCount}</span>
              </div>
            </div>

            {positions.length > 0 && (
              <div className="portfolio-positions">
                <h3 className="positions-header">Positions</h3>
                <div className="positions-list">
                  <div className="positions-table">
                    <div className="positions-table-header">
                      <div className="pos-col symbol">Symbol</div>
                      <div className="pos-col security">Security ID</div>
                      <div className="pos-col product">Product</div>
                      <div className="pos-col type">Type</div>
                      <div className="pos-col qty">Qty</div>
                      <div className="pos-col price">Avg Price</div>
                      <div className="pos-col price">LTP</div>
                      <div className="pos-col value">Value</div>
                      <div className="pos-col pnl">P&L</div>
                    </div>
                    <div className="positions-table-body">
                      {positions.map((position, index) => {
                        const positionPnlClass = position.pnl >= 0 ? 'positive' : 'negative';
                        return (
                          <div key={`${position.securityId || position.symbol}-${position.exchange}-${index}`} className="positions-table-row">
                            <div className="pos-col symbol">
                              <div className="symbol-name">{position.symbol}</div>
                              <div className="symbol-exchange">{position.exchange || position.exchangeSegment || 'N/A'}</div>
                            </div>
                            <div className="pos-col security">
                              <div className="security-id">{position.securityId || 'N/A'}</div>
                              {position.dhanClientId && (
                                <div className="client-id" style={{ fontSize: '0.7rem', opacity: 0.7 }}>
                                  {position.dhanClientId}
                                </div>
                              )}
                            </div>
                            <div className="pos-col product">
                              <div className="product-type">{position.productType || 'N/A'}</div>
                            </div>
                            <div className="pos-col type">
                              <div className="position-type">{position.positionType || 'N/A'}</div>
                            </div>
                            <div className="pos-col qty">{position.quantity}</div>
                            <div className="pos-col price">{formatCurrency(position.averagePrice)}</div>
                            <div className="pos-col price">{formatCurrency(position.lastPrice || position.ltp || 0)}</div>
                            <div className="pos-col value">{formatCurrency(position.currentValue)}</div>
                            <div className={`pos-col pnl ${positionPnlClass}`}>
                              <div className="pnl-amount">
                                {position.pnl >= 0 ? '+' : ''}{formatCurrency(position.pnl)}
                              </div>
                              <div className="pnl-percent">{formatPercentage(position.pnlPercentage)}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {positions.length === 0 && !isLoading && !error && (
              <div className="portfolio-empty">
                <span>No open positions</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

