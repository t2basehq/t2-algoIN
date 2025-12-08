'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useNotifications, Notification } from '../hooks/useNotifications';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import ConfirmationDialog from '../components/ConfirmationDialog';

export default function NotificationsPage() {
    const [isMounted, setIsMounted] = useState(false);
    const { connectionStatus } = useMarketData();
    const { session } = useAuth();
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

    const {
        notifications,
        isLoading,
        error,
        refetch,
        markAsRead,
        markAllAsRead,
        unreadCount,
    } = useNotifications();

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

    const formatDate = (dateString?: string) => {
        if (!dateString) return 'Unknown date';
        const date = new Date(dateString);
        const now = new Date();
        const diffInMs = now.getTime() - date.getTime();
        const diffInMinutes = Math.floor(diffInMs / 60000);
        const diffInHours = Math.floor(diffInMs / 3600000);
        const diffInDays = Math.floor(diffInMs / 86400000);

        if (diffInMinutes < 1) return 'Just now';
        if (diffInMinutes < 60)
            return `${diffInMinutes} minute${diffInMinutes > 1 ? 's' : ''} ago`;
        if (diffInHours < 24)
            return `${diffInHours} hour${diffInHours > 1 ? 's' : ''} ago`;
        if (diffInDays < 7)
            return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;

        return date.toLocaleDateString('en-IN', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const getNotificationIcon = (type: Notification['type']) => {
        switch (type) {
            case 'success':
                return '✓';
            case 'error':
                return '✕';
            case 'warning':
                return '⚠';
            case 'info':
            default:
                return 'ℹ';
        }
    };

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
            <PageLayout>
                <div
                    className={`container ${isKilled ? 'killswitch-active' : ''}`}
                    data-killswitch-state={isKilled ? 'killed' : 'active'}
                >
                    <main>
                        <div className="notifications-content">
                            <div className="notifications-header">
                                <div>
                                    <h1>Notifications</h1>
                                    {unreadCount > 0 && (
                                        <span className="unread-badge">
                                            {unreadCount} unread
                                        </span>
                                    )}
                                </div>
                                {session?.access_token && (
                                    <div className="notifications-actions">
                                        {unreadCount > 0 && (
                                            <button
                                                className="btn-mark-all-read"
                                                onClick={markAllAsRead}
                                                disabled={isLoading}
                                            >
                                                Mark all as read
                                            </button>
                                        )}
                                        <button
                                            className="btn-refresh"
                                            onClick={refetch}
                                            disabled={isLoading}
                                            title="Refresh notifications"
                                        >
                                            ↻
                                        </button>
                                    </div>
                                )}
                            </div>

                            {!session?.access_token ? (
                                <div className="notifications-empty">
                                    <p>
                                        Please sign in to view your
                                        notifications.
                                    </p>
                                </div>
                            ) : error ? (
                                <div className="notifications-error">
                                    <p>Error: {error}</p>
                                    <button
                                        className="btn-retry"
                                        onClick={refetch}
                                    >
                                        Retry
                                    </button>
                                </div>
                            ) : isLoading ? (
                                <div className="notifications-loading">
                                    <p>Loading notifications...</p>
                                </div>
                            ) : notifications.length === 0 ? (
                                <div className="notifications-empty">
                                    <p>No notifications yet.</p>
                                    <p className="empty-subtitle">
                                        You'll see notifications here when there
                                        are updates.
                                    </p>
                                </div>
                            ) : (
                                <div className="notifications-list">
                                    {notifications.map((notification) => (
                                        <div
                                            key={notification.id}
                                            className={`notification-card ${notification.is_read ? 'read' : 'unread'} notification-${notification.type}`}
                                        >
                                            <div className="notification-card-content">
                                                <div className="notification-icon">
                                                    {getNotificationIcon(
                                                        notification.type,
                                                    )}
                                                </div>
                                                <div className="notification-details">
                                                    {notification.title && (
                                                        <h3 className="notification-title">
                                                            {notification.title}
                                                        </h3>
                                                    )}
                                                    <p className="notification-message">
                                                        {notification.message}
                                                    </p>
                                                    <div className="notification-meta">
                                                        <span className="notification-time">
                                                            {formatDate(
                                                                notification.created_at,
                                                            )}
                                                        </span>
                                                        {notification.metadata
                                                            ?.source && (
                                                            <span className="notification-source">
                                                                •{' '}
                                                                {
                                                                    notification
                                                                        .metadata
                                                                        .source
                                                                }
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                {!notification.is_read && (
                                                    <button
                                                        className="btn-mark-read"
                                                        onClick={() =>
                                                            markAsRead(
                                                                notification.id,
                                                            )
                                                        }
                                                        title="Mark as read"
                                                    >
                                                        ✓
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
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
                isLoading={isProcessing}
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
                isLoading={isProcessing}
            />
        </>
    );
}
