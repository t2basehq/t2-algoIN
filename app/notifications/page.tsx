'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import NotificationBar from '../components/NotificationBar';
import PageLayout from '../components/PageLayout';
import ConfirmationDialog from '../components/ConfirmationDialog';

export default function NotificationsPage() {
  const [isMounted, setIsMounted] = useState(false);
  const {
    connectionStatus,
  } = useMarketData();
  
  const {
    isKilled,
    showKillConfirm,
    showRestartConfirm,
    closeKillConfirm,
    closeRestartConfirm,
    kill,
    restart,
  } = useKillSwitch();

  const handleKillConfirm = async () => {
    try {
      await kill();
    } catch (error) {
      alert('Failed to kill connections. Please try again.');
    }
  };

  const handleRestartConfirm = async () => {
    try {
      await restart();
    } catch (error) {
      alert('Failed to restart connections. Please try again.');
    }
  };

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return (
      <>
        <Header connectionStatus="connecting" />
        <PageLayout>
          <div className="container">
            <main>
              <div className="notifications-content">
                <h1>Notifications</h1>
                <p>Loading...</p>
              </div>
            </main>
          </div>
        </PageLayout>
      </>
    );
  }

  return (
    <>
      <Header connectionStatus={connectionStatus} />
      <NotificationBar />
      <PageLayout>
        <div className={`container ${isKilled ? 'killswitch-active' : ''}`} data-killswitch-state={isKilled ? 'killed' : 'active'}>
          <main>
            <div className="notifications-content">
              <h1>Notifications</h1>
              <p>Notifications page content will be implemented here.</p>
            </div>
          </main>
        </div>
      </PageLayout>
      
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
    </>
  );
}

