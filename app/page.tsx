'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from './hooks/useMarketData';
import Header from './components/Header';
import MarketStatusCard from './components/MarketStatusCard';
import TimeCard from './components/TimeCard';
import PortfolioCard from './components/PortfolioCard';
import ActivityCard from './components/ActivityCard';

export default function Home() {
  const [isMounted, setIsMounted] = useState(false);
  const {
    marketStatus,
    currentTime,
    isMarketOpen,
    connectionStatus,
    activities,
  } = useMarketData();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const marketHours = marketStatus
    ? `${marketStatus.open} - ${marketStatus.close} IST`
    : '09:15 - 15:30 IST';

  // Prevent hydration mismatch by not rendering time-dependent content until mounted
  if (!isMounted) {
    return (
      <div className="container">
        <Header connectionStatus="connecting" />
        <main>
          <div className="dashboard-grid">
            <MarketStatusCard
              exchange={marketStatus?.exchange}
              marketHours={marketHours}
              isMarketOpen={undefined}
            />
            <TimeCard currentTime="--:--:--" />
            <PortfolioCard />
          </div>
          <ActivityCard activities={[]} />
        </main>
      </div>
    );
  }

  return (
    <div className="container">
      <Header connectionStatus={connectionStatus} />
      <main>
        <div className="dashboard-grid">
          <MarketStatusCard
            exchange={marketStatus?.exchange}
            marketHours={marketHours}
            isMarketOpen={isMarketOpen}
          />
          <TimeCard currentTime={currentTime} />
          <PortfolioCard />
        </div>
        <ActivityCard activities={activities} />
      </main>
    </div>
  );
}

