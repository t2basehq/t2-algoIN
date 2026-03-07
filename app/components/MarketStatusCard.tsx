'use client';

import CustomLoader from './CustomLoader';
import { useSystemHealth } from '../hooks/useSystemHealth';

interface MarketStatusCardProps {
    exchange?: string;
    marketHours?: string;
    isMarketOpen?: boolean;
}

/**
 * Get overall health status for Market Data based on status and connected
 */
function getMarketDataHealthStatus(
    status: string,
    connected: boolean,
): 'green' | 'yellow' | 'red' {
    const isStatusGood =
        status === 'operational' || status === 'connected' || status === 'ok';
    const isStatusBad =
        status === 'down' ||
        status === 'disconnected' ||
        status === 'error' ||
        status === 'reconnecting';

    if (isStatusGood && connected) return 'green';
    if (isStatusBad && !connected) return 'red';
    return 'yellow';
}

/**
 * Get overall health status for Trading based on 4 metrics
 */
function getTradingHealthStatus(
    status: string,
    reachable: boolean,
    latencyMs: number,
    tokenValid: boolean,
): 'green' | 'yellow' | 'red' {
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isReachableGood = reachable;
    const isLatencyGood = latencyMs < 1000;
    const isTokenValid = tokenValid;

    let workingCount = 0;
    if (isStatusGood) workingCount++;
    if (isReachableGood) workingCount++;
    if (isLatencyGood) workingCount++;
    if (isTokenValid) workingCount++;

    if (workingCount === 4) return 'green';
    if (workingCount <= 2) return 'red';
    return 'yellow';
}

/**
 * Get overall health status for System based on 3 metrics
 */
function getSystemHealthStatus(
    status: string,
    uptimeSeconds: number,
    memoryMB: number,
): 'green' | 'red' {
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isUptimeGood = uptimeSeconds > 0;
    const isMemoryGood = memoryMB > 0 && memoryMB < 102400;

    if (!isStatusGood) return 'red';
    if (isStatusGood && isUptimeGood && isMemoryGood) return 'green';
    return 'red';
}

/**
 * Get overall health status for Database based on 3 metrics
 */
function getDatabaseHealthStatus(
    status: string,
    connected: boolean,
    latencyMs: number,
): 'green' | 'yellow' | 'red' {
    const isStatusGood =
        status === 'operational' || status === 'ok' || status === 'connected';
    const isConnectedGood = connected;
    const isLatencyGood = latencyMs < 1000;

    let workingCount = 0;
    if (isStatusGood) workingCount++;
    if (isConnectedGood) workingCount++;
    if (isLatencyGood) workingCount++;

    if (workingCount <= 1) return 'red';
    if (workingCount === 3) return 'green';
    return 'yellow';
}

/**
 * Get overall health status for Workers based on 4 worker metrics
 */
function getWorkersHealthStatus(
    ordersPolling: { lastHeartbeatAt: string | null; status?: string },
    marketFeedWorker: { lastHeartbeatAt: string | null; status?: string },
    tpEngine: { lastHeartbeatAt: string | null; status?: string },
    notifications: { lastHeartbeatAt: string | null; status?: string },
): 'green' | 'yellow' | 'red' {
    const now = Date.now();
    const fiveMinutesAgo = now - 300000;

    const isOrdersPollingWorking = ordersPolling.status === 'idle'
        ? true
        : ordersPolling.lastHeartbeatAt
            ? new Date(ordersPolling.lastHeartbeatAt).getTime() > fiveMinutesAgo
            : false;

    const isMarketFeedWorking = marketFeedWorker.lastHeartbeatAt
        ? new Date(marketFeedWorker.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    const isTpEngineWorking = tpEngine.status === 'idle'
        ? true
        : tpEngine.lastHeartbeatAt
            ? new Date(tpEngine.lastHeartbeatAt).getTime() > fiveMinutesAgo
            : false;

    const isNotificationsWorking = notifications.lastHeartbeatAt
        ? new Date(notifications.lastHeartbeatAt).getTime() > fiveMinutesAgo
        : false;

    let workingCount = 0;
    if (isOrdersPollingWorking) workingCount++;
    if (isMarketFeedWorking) workingCount++;
    if (isTpEngineWorking) workingCount++;
    if (isNotificationsWorking) workingCount++;

    if (workingCount === 0) return 'red';
    if (workingCount === 4) return 'green';
    return 'yellow';
}

/**
 * Get status color for display
 */
function getStatusColor(status: 'green' | 'yellow' | 'red'): string {
    switch (status) {
        case 'green':
            return '#10b981';
        case 'yellow':
            return '#f59e0b';
        case 'red':
            return '#ef4444';
    }
}

/**
 * Compact System Health Component
 * Displays horizontal health status icons
 */
function CompactSystemHealth() {
    const {
        systemHealth,
        webSocketStatus,
        databaseStatus,
        tradingStatus,
        workersStatus,
        isLoading,
    } = useSystemHealth();

    // Calculate health statuses
    const healthItems = [];

    // Trading
    if (tradingStatus) {
        const status = getTradingHealthStatus(
            tradingStatus.status,
            tradingStatus.restReachable,
            tradingStatus.lastRestLatencyMs,
            tradingStatus.tokenValid,
        );
        healthItems.push({
            icon: '⚡',
            label: 'Trading',
            status,
        });
    }

    // Market Data
    if (webSocketStatus) {
        const status = getMarketDataHealthStatus(
            webSocketStatus.status,
            webSocketStatus.connected,
        );
        healthItems.push({
            icon: '📡',
            label: 'Market Data',
            status,
        });
    }

    // Database
    if (databaseStatus) {
        const status = getDatabaseHealthStatus(
            databaseStatus.status,
            databaseStatus.connected,
            databaseStatus.latencyMs,
        );
        healthItems.push({
            icon: '🗄️',
            label: 'Database',
            status,
        });
    }

    // Workers
    if (workersStatus) {
        const status = getWorkersHealthStatus(
            workersStatus.ordersPolling,
            workersStatus.marketFeedWorker,
            workersStatus.tpEngine,
            workersStatus.notifications,
        );
        healthItems.push({
            icon: '🔧',
            label: 'Workers',
            status,
        });
    }

    // System
    if (systemHealth) {
        const status = getSystemHealthStatus(
            systemHealth.status,
            systemHealth.uptimeSeconds,
            systemHealth.memoryMB,
        );
        healthItems.push({
            icon: '💻',
            label: 'System',
            status,
        });
    }

    if (isLoading && healthItems.length === 0) {
        return (
            <div style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 0',
                fontSize: '0.75rem',
                color: 'var(--text-tertiary)'
            }}>
                <CustomLoader size="sm" color="var(--primary-color)" />
                <span>Loading...</span>
            </div>
        );
    }

    if (healthItems.length === 0) {
        return null;
    }

    return (
        <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '1rem',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '0.5rem 0',
            marginBottom: '1rem',
            borderBottom: '1px solid var(--divider)',
            paddingBottom: '1rem',
        }}>
            {healthItems.map((item) => {
                const statusColor = getStatusColor(item.status);
                const statusText = item.status === 'green'
                    ? 'Operational'
                    : item.status === 'yellow'
                        ? 'Degraded'
                        : 'Down';
                return (
                    <div
                        key={item.label}
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '0.25rem',
                            minWidth: '60px',
                        }}
                        title={`${item.label}: ${statusText}`}
                    >
                        <div
                            style={{
                                fontSize: '1.5rem',
                                lineHeight: 1,
                                filter: item.status === 'green'
                                    ? 'none'
                                    : item.status === 'yellow'
                                        ? 'grayscale(0.3) brightness(0.9)'
                                        : 'grayscale(0.6) brightness(0.7)',
                                transition: 'all 0.3s ease',
                            }}
                        >
                            {item.icon}
                        </div>
                        <div
                            style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                backgroundColor: statusColor,
                                boxShadow: `0 0 6px ${statusColor}50`,
                                transition: 'all 0.3s ease',
                            }}
                        />
                        <span
                            style={{
                                fontSize: '0.625rem',
                                color: 'var(--text-tertiary)',
                                fontWeight: 500,
                                textAlign: 'center',
                            }}
                        >
                            {item.label}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

export default function MarketStatusCard({
    exchange = 'NSE',
    marketHours = '09:15 - 15:30 IST',
}: MarketStatusCardProps) {

    return (
        <div className="card market-status-card">
            <div className="card-header">
                <h2>Market Status</h2>
                <span className="card-icon">📊</span>
            </div>
            <div className="card-content">
                <CompactSystemHealth />
                <div className="market-info">
                    <div className="info-item">
                        <span className="label">Exchange:</span>
                        <span className="value">{exchange}</span>
                    </div>
                    <div className="info-item">
                        <span className="label">Market Hours:</span>
                        <span className="value">{marketHours}</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

