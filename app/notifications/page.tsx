'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useNotifications, Notification } from '../hooks/useNotifications';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import ConfirmationDialog from '../components/ConfirmationDialog';

export default function NotificationsPage() {
    const [isMounted, setIsMounted] = useState(false);
    const hasMarkedAsReadRef = useRef(false);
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

    // Filter notifications to show only today's notifications by default
    const isToday = (dateString?: string): boolean => {
        if (!dateString) return false;
        const notificationDate = new Date(dateString);
        const today = new Date();
        
        // Compare year, month, and day
        return (
            notificationDate.getFullYear() === today.getFullYear() &&
            notificationDate.getMonth() === today.getMonth() &&
            notificationDate.getDate() === today.getDate()
        );
    };

    // Filter notifications to show only today's notifications
    const todayNotifications = useMemo(() => {
        return notifications.filter((notification) =>
            isToday(notification.created_at),
        );
    }, [notifications]);

    // Calculate unread count for today's notifications only
    const todayUnreadCount = useMemo(() => {
        return todayNotifications.filter((n) => !n.is_read).length;
    }, [todayNotifications]);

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

    // Automatically mark all notifications as read when page loads (only once per visit)
    useEffect(() => {
        if (
            isMounted &&
            session?.access_token &&
            notifications.length > 0 &&
            !hasMarkedAsReadRef.current
        ) {
            // Mark all notifications as read when user visits the page
            const markAllAsReadOnVisit = async () => {
                try {
                    hasMarkedAsReadRef.current = true; // Set flag before API call to prevent duplicate calls
                    await markAllAsRead();
                } catch (error) {
                    console.error(
                        'Error marking all notifications as read on page visit:',
                        error,
                    );
                    hasMarkedAsReadRef.current = false; // Reset flag on error so it can retry
                }
            };

            markAllAsReadOnVisit();
        }
    }, [
        isMounted,
        session?.access_token,
        notifications.length,
        markAllAsRead,
    ]);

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
                                    <div>
                                        <span className="notifications-subtitle">
                                            Today's notifications
                                        </span>
                                        {todayUnreadCount > 0 && (
                                            <span className="unread-badge">
                                                {todayUnreadCount} unread
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {session?.access_token && (
                                    <div className="notifications-actions">
                                        {todayUnreadCount > 0 && (
                                            <button
                                                className="btn-mark-all-read"
                                                onClick={async () => {
                                                    // Mark all today's unread notifications as read
                                                    const todayUnread = todayNotifications.filter(
                                                        (n) => !n.is_read,
                                                    );
                                                    for (const notification of todayUnread) {
                                                        await markAsRead(notification.id);
                                                    }
                                                }}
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
                            ) : todayNotifications.length === 0 ? (
                                <div className="notifications-empty">
                                    <p>No notifications for today.</p>
                                    <p className="empty-subtitle">
                                        You'll see today's notifications here when there
                                        are updates.
                                    </p>
                                </div>
                            ) : (
                                <div className="notifications-list">
                                    {todayNotifications.map((notification) => (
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
