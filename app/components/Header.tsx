'use client';

interface HeaderProps {
  connectionStatus: 'connected' | 'disconnected' | 'connecting';
}

export default function Header({ connectionStatus }: HeaderProps) {
  const getStatusText = () => {
    switch (connectionStatus) {
      case 'connected':
        return 'Connected';
      case 'disconnected':
        return 'Disconnected';
      default:
        return 'Connecting...';
    }
  };

  return (
    <header>
      <div className="header-content">
        <h1>📈 Trade Automation</h1>
        <p className="subtitle">Indian Stock Market Automation Dashboard</p>
      </div>
      <div className="header-right">
        <div className="nifty-indicator">
          <span className="nifty-label">Nifty</span>
          <span className="nifty-value">26175</span>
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
          <span className="status-text">{getStatusText()}</span>
        </div>
      </div>
    </header>
  );
}

