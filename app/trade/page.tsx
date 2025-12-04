'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useOrdersData } from '../hooks/useOrdersData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import NotificationBar from '../components/NotificationBar';
import PageLayout from '../components/PageLayout';
import PositionCard from '../components/PositionCard';
import ActivityCard from '../components/ActivityCard';
import ConfirmationDialog from '../components/ConfirmationDialog';

export default function TradePage() {
  const [isMounted, setIsMounted] = useState(false);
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
                    onClick={() => refetchOrders()}
                    disabled={ordersLoading}
                    className="refresh-button"
                    title="Refresh orders"
                  >
                    {ordersLoading ? (
                      <span className="button-spinner"></span>
                    ) : (
                      '🔄'
                    )}
                  </button>
                </div>
                
                {ordersLoading ? (
                  <div className="positions-loading">
                    <div className="spinner"></div>
                  </div>
                ) : ordersError ? (
                  <div className="positions-error">
                    <span>Error: {ordersError}</span>
                    <button
                      onClick={() => refetchOrders()}
                      disabled={ordersLoading}
                      className="retry-button"
                    >
                      {ordersLoading ? (
                        <>
                          <span className="button-spinner"></span>
                          <span>Retrying...</span>
                        </>
                      ) : (
                        'Retry'
                      )}
                    </button>
                  </div>
                ) : !ordersData || ordersData.orders.length === 0 ? (
                  <div className="positions-empty">
                    <div className="empty-state-icon">📋</div>
                    <h3 className="empty-state-title">No orders placed in Dhan</h3>
                    <p className="empty-state-message">There are no orders to display at the moment.</p>
                    <button
                      onClick={() => refetchOrders()}
                      disabled={ordersLoading}
                      className="empty-state-refresh-button"
                    >
                      {ordersLoading ? (
                        <>
                          <span className="button-spinner"></span>
                          <span>Refreshing...</span>
                        </>
                      ) : (
                        <>
                          <span>🔄</span>
                          <span>Refresh for new data</span>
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

