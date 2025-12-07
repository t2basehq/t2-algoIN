'use client';

import { useSystemHealth } from '../hooks/useSystemHealth';

/**
 * Get status color for traffic light
 */
function getStatusColor(status: string): string {
    switch (status) {
        case 'operational':
        case 'ok':
        case 'connected':
            return 'bg-green-500';
        case 'degraded':
        case 'warning':
        case 'stale':
            return 'bg-yellow-500';
        case 'down':
        case 'error':
        case 'disconnected':
        case 'reconnecting':
            return 'bg-red-500';
        default:
            return 'bg-gray-500';
    }
}

/**
 * Format uptime
 */
function formatUptime(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (days > 0) {
        return `${days}d ${hours}h ${minutes}m`;
    } else if (hours > 0) {
        return `${hours}h ${minutes}m`;
    } else {
        return `${minutes}m`;
    }
}

/**
 * Format time ago
 */
function formatTimeAgo(isoString: string | null): string {
    if (!isoString) return 'Never';

    const date = new Date(isoString);
    const now = new Date();
    const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSeconds < 60) {
        return `${diffSeconds}s ago`;
    } else if (diffSeconds < 3600) {
        return `${Math.floor(diffSeconds / 60)}m ago`;
    } else if (diffSeconds < 86400) {
        return `${Math.floor(diffSeconds / 3600)}h ago`;
    } else {
        return `${Math.floor(diffSeconds / 86400)}d ago`;
    }
}

/**
 * Format date and time for display
 */
function formatDateTime(date: Date | null): string {
    if (!date) return 'Never';

    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    });
}

export default function SystemHealth() {
    const {
        systemHealth,
        webSocketStatus,
        databaseStatus,
        tradingStatus,
        workersStatus,
        isLoading,
        error,
        lastUpdated,
        refetch,
    } = useSystemHealth();

    if (isLoading && !systemHealth) {
        return (
            <div className="system-health-container">
                <div className="system-health-content">
                    <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
                        <p className="mt-4 text-gray-600">
                            Loading system health...
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="system-health-container">
            <div className="system-health-content">
                {/* Header Section */}
                <div
                    className="mb-5 pb-4 border-b flex-shrink-0 w-full rounded-lg px-4 py-3"
                    style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-color)',
                    }}
                >
                    <div className="flex items-center gap-2 mb-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></div>
                        <h1
                            className="text-lg font-bold tracking-tight"
                            style={{ color: 'var(--text-primary)' }}
                        >
                            System Health
                        </h1>
                    </div>
                    <div className="pl-3.5">
                        <p
                            className="text-xs font-medium"
                            style={{ color: 'var(--text-secondary)' }}
                        >
                            Last updated at{' '}
                            <span
                                className="font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                            >
                                {lastUpdated
                                    ? formatDateTime(lastUpdated)
                                    : 'Loading...'}
                            </span>
                        </p>
                    </div>
                </div>

                {/* Health Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {/* Market Data (WebSocket) Card */}
                    {webSocketStatus && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Market Data
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(webSocketStatus.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {webSocketStatus.status}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Connected:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {webSocketStatus.connected
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Subscribed Symbols:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {webSocketStatus.subscribedSymbolsCount}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Last Tick Age:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {webSocketStatus.lastTickAgeSeconds}s
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Reconnects (1h):
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {webSocketStatus.reconnectsLastHour}
                                    </span>
                                </div>
                                {webSocketStatus.lastTickAt && (
                                    <div className="flex justify-between items-center gap-2 w-full">
                                        <span className="text-gray-600 flex-shrink-0">
                                            Last Tick:
                                        </span>
                                        <span className="font-medium text-right truncate min-w-0">
                                            {formatTimeAgo(
                                                webSocketStatus.lastTickAt,
                                            )}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Trading Card */}
                    {tradingStatus && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Trading
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(tradingStatus.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {tradingStatus.status}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Reachable:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.restReachable
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Latency:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.lastRestLatencyMs}ms
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Token Valid:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.tokenValid
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* System Card */}
                    {systemHealth && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    System
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(systemHealth.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {systemHealth.status}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Uptime:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {formatUptime(
                                            systemHealth.uptimeSeconds,
                                        )}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Memory:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {systemHealth.memoryMB} MB
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Database Card */}
                    {databaseStatus && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Database
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(databaseStatus.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {databaseStatus.status}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Connected:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {databaseStatus.connected
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Latency:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {databaseStatus.latencyMs}ms
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Exchange Connector Card */}
                    {tradingStatus && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Exchange Connector
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(tradingStatus.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {tradingStatus.status}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Token Valid:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.tokenValid
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Rate Limited:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.rateLimited
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Reachable:
                                    </span>
                                    <span className="font-medium text-right truncate min-w-0">
                                        {tradingStatus.restReachable
                                            ? 'Yes'
                                            : 'No'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Login/Auth Card */}
                    {systemHealth && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Login/Auth
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(systemHealth.services.auth)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {systemHealth.services.auth}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Workers Card */}
                    {workersStatus && (
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500 overflow-hidden flex flex-col max-h-64 w-full">
                            <div className="flex items-center justify-between mb-4 flex-shrink-0">
                                <h2 className="text-xl font-semibold text-gray-900 truncate">
                                    Workers
                                </h2>
                                <div
                                    className={`w-4 h-4 rounded-full flex-shrink-0 ${getStatusColor(workersStatus.status)}`}
                                ></div>
                            </div>
                            <div className="space-y-2 text-sm overflow-y-auto overflow-x-hidden flex-1 min-h-0 w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                                <div className="flex justify-between items-center gap-2 w-full">
                                    <span className="text-gray-600 flex-shrink-0">
                                        Overall Status:
                                    </span>
                                    <span className="font-medium capitalize text-right truncate min-w-0">
                                        {workersStatus.status}
                                    </span>
                                </div>
                                <div className="mt-4 space-y-2">
                                    <div className="flex justify-between items-center gap-2 w-full">
                                        <span className="text-gray-600 flex-shrink-0">
                                            Orders Polling:
                                        </span>
                                        <span className="font-medium text-right truncate min-w-0">
                                            {workersStatus.ordersPolling
                                                .lastHeartbeatAt
                                                ? formatTimeAgo(
                                                      workersStatus
                                                          .ordersPolling
                                                          .lastHeartbeatAt,
                                                  )
                                                : 'N/A'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full">
                                        <span className="text-gray-600 flex-shrink-0">
                                            Market Feed:
                                        </span>
                                        <span className="font-medium text-right truncate min-w-0">
                                            {workersStatus.marketFeedWorker
                                                .lastHeartbeatAt
                                                ? formatTimeAgo(
                                                      workersStatus
                                                          .marketFeedWorker
                                                          .lastHeartbeatAt,
                                                  )
                                                : 'N/A'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full">
                                        <span className="text-gray-600 flex-shrink-0">
                                            TP Engine:
                                        </span>
                                        <span className="font-medium text-right truncate min-w-0">
                                            {workersStatus.tpEngine
                                                .lastHeartbeatAt
                                                ? formatTimeAgo(
                                                      workersStatus.tpEngine
                                                          .lastHeartbeatAt,
                                                  )
                                                : 'N/A'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center gap-2 w-full">
                                        <span className="text-gray-600 flex-shrink-0">
                                            Notifications:
                                        </span>
                                        <span className="font-medium text-right truncate min-w-0">
                                            {workersStatus.notifications
                                                .lastHeartbeatAt
                                                ? formatTimeAgo(
                                                      workersStatus
                                                          .notifications
                                                          .lastHeartbeatAt,
                                                  )
                                                : 'N/A'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
