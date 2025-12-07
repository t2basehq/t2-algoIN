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
            <div className="system-health-container p-6">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
                    <p className="mt-4 text-gray-600">Loading system health...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="system-health-container p-6 max-w-7xl mx-auto">
            <div className="mb-6 flex justify-between items-center">
                <h1 className="text-3xl font-bold text-gray-900">System Health</h1>
                <div className="flex items-center gap-4">
                    {lastUpdated && (
                        <span className="text-sm text-gray-500">
                            Last updated: {lastUpdated.toLocaleTimeString()}
                        </span>
                    )}
                    <button
                        onClick={refetch}
                        className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
                    >
                        Refresh
                    </button>
                </div>
            </div>

            {error && (
                <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded text-red-700">
                    <p>Error: {error}</p>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* System Card */}
                {systemHealth && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">System</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(systemHealth.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{systemHealth.status}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Uptime:</span>
                                <span className="font-medium">{formatUptime(systemHealth.uptimeSeconds)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Memory:</span>
                                <span className="font-medium">{systemHealth.memoryMB} MB</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">CPU:</span>
                                <span className="font-medium">{systemHealth.cpuPercent.toFixed(1)}%</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Environment:</span>
                                <span className="font-medium capitalize">{systemHealth.environment}</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Trading Card */}
                {tradingStatus && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Trading</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(tradingStatus.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{tradingStatus.status}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Broker:</span>
                                <span className="font-medium capitalize">{tradingStatus.broker}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Reachable:</span>
                                <span className="font-medium">{tradingStatus.restReachable ? 'Yes' : 'No'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Latency:</span>
                                <span className="font-medium">{tradingStatus.lastRestLatencyMs}ms</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Token Valid:</span>
                                <span className="font-medium">{tradingStatus.tokenValid ? 'Yes' : 'No'}</span>
                            </div>
                            {tradingStatus.rateLimited && (
                                <div className="flex justify-between text-yellow-600">
                                    <span>Rate Limited:</span>
                                    <span className="font-medium">Yes</span>
                                </div>
                            )}
                            {tradingStatus.lastError && (
                                <div className="text-xs text-red-600 mt-2">
                                    Error: {tradingStatus.lastError}
                                </div>
                            )}
                            {tradingStatus.lastRestSuccessAt && (
                                <div className="flex justify-between text-xs text-gray-500">
                                    <span>Last Success:</span>
                                    <span>{formatTimeAgo(tradingStatus.lastRestSuccessAt)}</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Market Data (WebSocket) Card */}
                {webSocketStatus && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Market Data</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(webSocketStatus.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{webSocketStatus.status}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Connected:</span>
                                <span className="font-medium">{webSocketStatus.connected ? 'Yes' : 'No'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Subscribed Symbols:</span>
                                <span className="font-medium">{webSocketStatus.subscribedSymbolsCount}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Last Tick Age:</span>
                                <span className="font-medium">{webSocketStatus.lastTickAgeSeconds}s</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Reconnects (1h):</span>
                                <span className="font-medium">{webSocketStatus.reconnectsLastHour}</span>
                            </div>
                            {webSocketStatus.lastTickAt && (
                                <div className="flex justify-between text-xs text-gray-500">
                                    <span>Last Tick:</span>
                                    <span>{formatTimeAgo(webSocketStatus.lastTickAt)}</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Database Card */}
                {databaseStatus && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Database</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(databaseStatus.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{databaseStatus.status}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Connected:</span>
                                <span className="font-medium">{databaseStatus.connected ? 'Yes' : 'No'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Latency:</span>
                                <span className="font-medium">{databaseStatus.latencyMs}ms</span>
                            </div>
                            {databaseStatus.lastReadSuccessAt && (
                                <div className="flex justify-between text-xs text-gray-500">
                                    <span>Last Read:</span>
                                    <span>{formatTimeAgo(databaseStatus.lastReadSuccessAt)}</span>
                                </div>
                            )}
                            {databaseStatus.lastWriteSuccessAt && (
                                <div className="flex justify-between text-xs text-gray-500">
                                    <span>Last Write:</span>
                                    <span>{formatTimeAgo(databaseStatus.lastWriteSuccessAt)}</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Auth Card */}
                {systemHealth && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Login/Auth</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(systemHealth.services.auth)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{systemHealth.services.auth}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Environment:</span>
                                <span className="font-medium capitalize">{systemHealth.environment}</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Exchange Connector Card (mirrors Trading) */}
                {tradingStatus && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Exchange Connector</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(tradingStatus.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Status:</span>
                                <span className="font-medium capitalize">{tradingStatus.status}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Token Valid:</span>
                                <span className="font-medium">{tradingStatus.tokenValid ? 'Yes' : 'No'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Rate Limited:</span>
                                <span className="font-medium">{tradingStatus.rateLimited ? 'Yes' : 'No'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-600">Reachable:</span>
                                <span className="font-medium">{tradingStatus.restReachable ? 'Yes' : 'No'}</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Workers Card */}
                {workersStatus && (
                    <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-semibold text-gray-900">Workers</h2>
                            <div className={`w-4 h-4 rounded-full ${getStatusColor(workersStatus.status)}`}></div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-600">Overall Status:</span>
                                <span className="font-medium capitalize">{workersStatus.status}</span>
                            </div>
                            <div className="mt-4 space-y-3">
                                <div>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-gray-600 text-xs">Orders Polling:</span>
                                        <div className={`w-3 h-3 rounded-full ${getStatusColor(workersStatus.ordersPolling.status)}`}></div>
                                    </div>
                                    {workersStatus.ordersPolling.lastHeartbeatAt && (
                                        <div className="text-xs text-gray-500">
                                            {formatTimeAgo(workersStatus.ordersPolling.lastHeartbeatAt)}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-gray-600 text-xs">Market Feed:</span>
                                        <div className={`w-3 h-3 rounded-full ${getStatusColor(workersStatus.marketFeedWorker.status)}`}></div>
                                    </div>
                                    {workersStatus.marketFeedWorker.lastHeartbeatAt && (
                                        <div className="text-xs text-gray-500">
                                            {formatTimeAgo(workersStatus.marketFeedWorker.lastHeartbeatAt)}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-gray-600 text-xs">TP Engine:</span>
                                        <div className={`w-3 h-3 rounded-full ${getStatusColor(workersStatus.tpEngine.status)}`}></div>
                                    </div>
                                    {workersStatus.tpEngine.lastHeartbeatAt && (
                                        <div className="text-xs text-gray-500">
                                            {formatTimeAgo(workersStatus.tpEngine.lastHeartbeatAt)}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-gray-600 text-xs">Notifications:</span>
                                        <div className={`w-3 h-3 rounded-full ${getStatusColor(workersStatus.notifications.status)}`}></div>
                                    </div>
                                    {workersStatus.notifications.lastHeartbeatAt && (
                                        <div className="text-xs text-gray-500">
                                            {formatTimeAgo(workersStatus.notifications.lastHeartbeatAt)}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
