'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useOrdersData } from '../hooks/useOrdersData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import NotificationBar from '../components/NotificationBar';
import PageLayout from '../components/PageLayout';
import PositionCard from '../components/PositionCard';
import ActivityCard from '../components/ActivityCard';
import ConfirmationDialog from '../components/ConfirmationDialog';
import ConnectionBanner from '../components/ConnectionBanner';

export default function TradePage() {
  const [isMounted, setIsMounted] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { session } = useAuth();
  
  const {
    connectionStatus,
    activities,
  } = useMarketData();
  
  const {
    ordersData,
    isLoading: ordersLoading,
    error: ordersError,
    formatCurrency,
    formatDate,
    refetch: refetchOrders,
  } = useOrdersData();
  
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

  const handleSyncAndRefresh = async () => {
    if (!session?.access_token) {
      setSyncError('Not authenticated. Please sign in.');
      return;
    }

    setIsSyncing(true);
    setSyncError(null);

    try {
      // First, sync orders from DhanHQ API
      const syncResponse = await fetch('/api/v1/orders/sync', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!syncResponse.ok) {
        const errorData = await syncResponse.json().catch(() => ({}));
        const errorMessage = errorData.message || errorData.error?.message || `HTTP ${syncResponse.status}`;
        throw new Error(errorMessage);
      }

      const syncResult = await syncResponse.json();
      console.log('[TradePage] Orders synced successfully:', syncResult);

      // Then, refetch orders from database
      await refetchOrders();
    } catch (error: any) {
      console.error('[TradePage] Sync error:', error);
      setSyncError(error.message || 'Failed to sync orders from DhanHQ');
    } finally {
      setIsSyncing(false);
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
              <div className="trade-content">
                <div className="positions-section">
                  <h2>Orders</h2>
                  <div className="positions-grid">
                    <div className="loading-placeholder">
                      <div className="spinner"></div>
                    </div>
                  </div>
                </div>
                <ActivityCard activities={[]} />
              </div>
            </main>
          </div>
        </PageLayout>
      </>
    );
  }

  return (
    <>
      <ConnectionBanner />
      <Header connectionStatus={connectionStatus} />
      <NotificationBar />
      <PageLayout>
        <div className={`container ${isKilled ? 'killswitch-active' : ''}`} data-killswitch-state={isKilled ? 'killed' : 'active'}>
          <main>
            <div className="trade-content">
              {/* Orders Section */}
              <div className="positions-section">
                <div className="positions-header">
                  <h2>Orders</h2>
                  <button
                    onClick={handleSyncAndRefresh}
                    disabled={ordersLoading || isSyncing}
                    className="refresh-button"
                    title="Sync from DhanHQ and refresh orders"
                  >
                    {ordersLoading || isSyncing ? (
                      <span className="button-spinner"></span>
                    ) : (
                      '🔄'
                    )}
                  </button>
                </div>
                
                {syncError && (
                  <div className="sync-error" style={{
                    padding: '8px 12px',
                    marginBottom: '12px',
                    backgroundColor: '#fee',
                    border: '1px solid #fcc',
                    borderRadius: '4px',
                    color: '#c33',
                    fontSize: '14px',
                  }}>
                    Sync Error: {syncError}
                    <button
                      onClick={() => setSyncError(null)}
                      style={{
                        marginLeft: '8px',
                        padding: '2px 8px',
                        background: 'transparent',
                        border: '1px solid #c33',
                        borderRadius: '4px',
                        color: '#c33',
                        cursor: 'pointer',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                )}
                
                {ordersLoading || isSyncing ? (
                  <div className="positions-loading">
                    <div className="spinner"></div>
                    {isSyncing && (
                      <p style={{ marginTop: '12px', textAlign: 'center', color: '#666' }}>
                        Syncing orders from DhanHQ...
                      </p>
                    )}
                  </div>
                ) : ordersError ? (
                  <div className="positions-error">
                    <span>Error: {ordersError}</span>
                    <button
                      onClick={handleSyncAndRefresh}
                      disabled={ordersLoading || isSyncing}
                      className="retry-button"
                    >
                      {ordersLoading || isSyncing ? (
                        <>
                          <span className="button-spinner"></span>
                          <span>{isSyncing ? 'Syncing...' : 'Retrying...'}</span>
                        </>
                      ) : (
                        'Sync & Retry'
                      )}
                    </button>
                  </div>
                ) : !ordersData || ordersData.orders.length === 0 ? (
                  <div className="positions-empty">
                    <div className="empty-state-icon">📋</div>
                    <h3 className="empty-state-title">No orders placed in Dhan</h3>
                    <p className="empty-state-message">There are no orders to display at the moment.</p>
                    <button
                      onClick={handleSyncAndRefresh}
                      disabled={ordersLoading || isSyncing}
                      className="empty-state-refresh-button"
                    >
                      {ordersLoading || isSyncing ? (
                        <>
                          <span className="button-spinner"></span>
                          <span>{isSyncing ? 'Syncing...' : 'Refreshing...'}</span>
                        </>
                      ) : (
                        <>
                          <span>🔄</span>
                          <span>Sync from DhanHQ</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="positions-grid">
                    {ordersData.orders.map((order, index) => (
                      <PositionCard
                        key={`order-${order.orderId || order.symbol}-${index}`}
                        order={order}
                        formatCurrency={formatCurrency}
                        formatDate={formatDate}
                        onUpdate={refetchOrders}
                      />
                    ))}
                  </div>
                )}
              </div>
              
              {/* Live Activity Log Section */}
              <ActivityCard activities={activities} />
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

