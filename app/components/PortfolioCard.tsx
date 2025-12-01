'use client';

export default function PortfolioCard() {
  return (
    <div className="card portfolio-card">
      <div className="card-header">
        <h2>Portfolio</h2>
        <span className="card-icon">💼</span>
      </div>
      <div className="card-content">
        <div className="portfolio-stats">
          <div className="stat-item">
            <span className="stat-label">Total Value</span>
            <span className="stat-value">₹0.00</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">P&L</span>
            <span className="stat-value positive">+₹0.00</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Positions</span>
            <span className="stat-value">0</span>
          </div>
        </div>
      </div>
    </div>
  );
}

