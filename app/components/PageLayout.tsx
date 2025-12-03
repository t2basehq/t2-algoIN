'use client';

import SystemHealth from './SystemHealth';

interface PageLayoutProps {
  children: React.ReactNode;
}

export default function PageLayout({ children }: PageLayoutProps) {
  return (
    <div className="page-layout">
      <div className="system-health-section">
        <SystemHealth />
      </div>
      <div className="page-content-section">
        {children}
      </div>
    </div>
  );
}

