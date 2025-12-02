'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from './hooks/useMarketData';
import { useKillSwitch } from './contexts/KillSwitchContext';
import Header from './components/Header';
import MarketStatusCard from './components/MarketStatusCard';
import TimeCard from './components/TimeCard';
import PortfolioCard from './components/PortfolioCard';
import ActivityCard from './components/ActivityCard';
import ConfirmationDialog from './components/ConfirmationDialog';

export default function Home() {
  const [isMounted, setIsMounted] = useState(false);
  const {
    marketStatus,
    currentTime,
    isMarketOpen,
    connectionStatus,
    activities,
  } = useMarketData();
  
  const {
    isKilled,
    showKillConfirm,
    showRestartConfirm,
    isProcessing,
    closeKillConfirm,
    closeRestartConfirm,
    kill,
    restart,
  } = useKillSwitch();

  const handleKillConfirm = async () => {
    try {
      await kill();
    } catch (error) {
      console.error('[Home] Failed to kill connections:', error);
      alert('Failed to kill connections. Please try again.');
    }
  };

  const handleRestartConfirm = async () => {
    try {
      await restart();
    } catch (error) {
      console.error('[Home] Failed to restart connections:', error);
      alert('Failed to restart connections. Please try again.');
    }
  };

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
    <div className={`container ${isKilled ? 'killswitch-active' : ''}`} data-killswitch-state={isKilled ? 'killed' : 'active'}>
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
      
      {/* Confirmation Dialogs - Rendered at page level for proper centering */}
      <ConfirmationDialog
        isOpen={showKillConfirm}
        title="Kill All Connections"
        message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
        confirmText="Kill All"
        cancelText="Cancel"
        type="danger"
        onConfirm={handleKillConfirm}
        onCancel={closeKillConfirm}
      />
      
      <ConfirmationDialog
        isOpen={showRestartConfirm}
        title="Restart All Connections"
        message="Are you sure you want to restart all API and WebSocket connections? This will reconnect all data feeds."
        confirmText="Restart All"
        cancelText="Cancel"
        type="info"
        onConfirm={handleRestartConfirm}
        onCancel={closeRestartConfirm}
      />
    </div>
  );
}

