'use client';

interface TimeCardProps {
  currentTime: string;
}

export default function TimeCard({ currentTime }: TimeCardProps) {
  return (
    <div className="card time-card">
      <div className="card-header">
        <h2>Current Time</h2>
        <span className="card-icon">🕐</span>
      </div>
      <div className="card-content">
        <div className="time-display">
          <div className="time-value">{currentTime}</div>
          <div className="time-label">IST (Indian Standard Time)</div>
        </div>
      </div>
    </div>
  );
}

