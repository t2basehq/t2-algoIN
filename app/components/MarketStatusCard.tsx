'use client';

interface MarketStatusCardProps {
  exchange?: string;
  status?: string;
  marketHours?: string;
  isMarketOpen?: boolean;
}

export default function MarketStatusCard({
  exchange = 'NSE',
  status = 'Checking...',
  marketHours = '09:15 - 15:30 IST',
  isMarketOpen,
}: MarketStatusCardProps) {
  const statusText = isMarketOpen !== undefined 
    ? (isMarketOpen ? 'OPEN' : 'CLOSED')
    : status;
  
  const statusClass = isMarketOpen !== undefined
    ? (isMarketOpen ? 'market-open' : 'market-closed')
    : '';

  return (
    <div className="card market-status-card">
      <div className="card-header">
        <h2>Market Status</h2>
        <span className="card-icon">📊</span>
      </div>
      <div className="card-content">
        <div className="market-info">
          <div className="info-item">
            <span className="label">Exchange:</span>
            <span className="value">{exchange}</span>
          </div>
          <div className="info-item">
            <span className="label">Status:</span>
            <span className={`value ${statusClass}`}>{statusText}</span>
          </div>
          <div className="info-item">
            <span className="label">Market Hours:</span>
            <span className="value">{marketHours}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

