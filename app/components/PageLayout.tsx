'use client';

import SystemHealth from './SystemHealth';
import { useKillSwitch } from '../contexts/KillSwitchContext';

interface PageLayoutProps {
  children: React.ReactNode;
}

export default function PageLayout({ children }: PageLayoutProps) {
  const { isKilled } = useKillSwitch();
  
  return (
    <div className="page-layout">
      <div className="system-health-section">
        <SystemHealth />
      </div>
      <div 
        className="page-content-section"
        style={{
          opacity: isKilled ? 0.4 : 1,
          filter: isKilled ? 'grayscale(0.6) brightness(0.6)' : 'none',
          pointerEvents: isKilled ? 'none' : 'auto',
          transition: 'opacity 0.3s ease-in-out, filter 0.3s ease-in-out',
        }}
      >
        {children}
      </div>
    </div>
  );
}

