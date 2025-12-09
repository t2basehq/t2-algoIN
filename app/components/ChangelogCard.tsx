'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useNotifications, Notification } from '../hooks/useNotifications';

interface ChangelogCardProps {
    // No props needed - component will fetch its own data
}

// Constant for loading placeholder items
const LOADING_PLACEHOLDER_ITEMS = Array.from({ length: 5 }, (_, i) => ({
    isPlaceholder: true,
    id: `loading-placeholder-${i}`,
}));

export default function ChangelogCard({}: ChangelogCardProps) {
    const { notifications, isLoading, error } = useNotifications();
    const [isMounted, setIsMounted] = useState(false);
    const router = useRouter();

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // Filter notifications by current date and format time
    const todayNotifications = useMemo(() => {
        if (!isMounted) return [];

        const today = new Date();
        const todayStart = new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate(),
        );
        const todayEnd = new Date(todayStart);
        todayEnd.setDate(todayEnd.getDate() + 1);

        const filtered = notifications
            .filter((notif) => {
                if (!notif.created_at) return false;
                const notifDate = new Date(notif.created_at);
                // Check if notification is from today (between start and end of today)
                return notifDate >= todayStart && notifDate < todayEnd;
            })
            .sort((a, b) => {
                // Sort by oldest first (oldest at bottom, newest at top)
                const timeA = a.created_at
                    ? new Date(a.created_at).getTime()
                    : 0;
                const timeB = b.created_at
                    ? new Date(b.created_at).getTime()
                    : 0;
                return timeA - timeB;
            })
            .slice(-5); // Get last 5 (most recent) notifications

        return filtered;
    }, [notifications, isMounted]);

    // Create array with 5 items: placeholders + actual notifications
    const displayItems = useMemo(() => {
        const items = [];
        const maxItems = 5;
        const actualCount = todayNotifications.length;
        const placeholderCount = maxItems - actualCount;

        // Add placeholder items at the top (if needed)
        for (let i = 0; i < placeholderCount; i++) {
            items.push({ isPlaceholder: true, id: `placeholder-${i}` });
        }

        // Add actual notifications at the bottom
        // Mark the latest (last) notification as the newest
        const notificationsWithNewFlag = todayNotifications.map(
            (notif, index) => ({
                ...notif,
                isLatest: index === todayNotifications.length - 1, // Last item is the latest
            }),
        );

        items.push(...notificationsWithNewFlag);

        return items;
    }, [todayNotifications]);

    // Format time as "X days ago", "X hours ago", etc.
    // Since we're filtering by today, this will typically show hours/minutes/just now
    const formatTimeAgo = (dateString: string): string => {
        if (!dateString) return '';

        const now = new Date();
        const date = new Date(dateString);
        const diffInMs = now.getTime() - date.getTime();

        // Handle negative differences (future dates) - shouldn't happen but just in case
        if (diffInMs < 0) return 'Just now';

        const diffInSeconds = Math.floor(diffInMs / 1000);
        const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
        const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
        const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

        if (diffInDays > 0) {
            return `${diffInDays} ${diffInDays === 1 ? 'day' : 'days'} ago`;
        } else if (diffInHours > 0) {
            return `${diffInHours} ${diffInHours === 1 ? 'hour' : 'hours'} ago`;
        } else if (diffInMinutes > 0) {
            return `${diffInMinutes} ${diffInMinutes === 1 ? 'minute' : 'minutes'} ago`;
        } else if (diffInSeconds > 0) {
            return `${diffInSeconds} ${diffInSeconds === 1 ? 'second' : 'seconds'} ago`;
        } else {
            return 'Just now';
        }
    };

    // Check if a notification is the latest one and should show "New" badge
    const shouldShowNewBadge = (item: any): boolean => {
        // Only show "New" badge for the latest notification
        return item.isLatest === true;
    };

    // Extract response message from notification main object fields (not metadata)
    const getResponseMessage = (item: any): string | null => {
        if (!item || item.isPlaceholder) return null;

        const notif = item as any;

        // Debug: Log the notification object to see what fields are available
        console.log('[ChangelogCard] Notification object:', notif);
        console.log('[ChangelogCard] Notification keys:', Object.keys(notif));

        // Check main object fields first (not metadata)
        // Common field names for response message in the main notification object
        if (
            notif.message_response &&
            typeof notif.message_response === 'string'
        ) {
            console.log(
                '[ChangelogCard] Found message_response:',
                notif.message_response,
            );
            return notif.message_response;
        }
        if (
            notif.response_message &&
            typeof notif.response_message === 'string'
        ) {
            console.log(
                '[ChangelogCard] Found response_message:',
                notif.response_message,
            );
            return notif.response_message;
        }
        if (notif.response && typeof notif.response === 'string') {
            console.log('[ChangelogCard] Found response:', notif.response);
            return notif.response;
        }
        if (notif.api_response && typeof notif.api_response === 'string') {
            console.log(
                '[ChangelogCard] Found api_response:',
                notif.api_response,
            );
            return notif.api_response;
        }
        if (
            notif.responseMessage &&
            typeof notif.responseMessage === 'string'
        ) {
            console.log(
                '[ChangelogCard] Found responseMessage:',
                notif.responseMessage,
            );
            return notif.responseMessage;
        }

        // Check if response is an object and try to stringify it
        if (notif.response && typeof notif.response === 'object') {
            const responseStr = JSON.stringify(notif.response, null, 2);
            console.log(
                '[ChangelogCard] Found response (object):',
                responseStr,
            );
            return responseStr;
        }

        // Only check metadata as a last resort fallback
        if (
            notif.metadata?.message_response &&
            typeof notif.metadata.message_response === 'string'
        ) {
            console.log(
                '[ChangelogCard] Found metadata.message_response:',
                notif.metadata.message_response,
            );
            return notif.metadata.message_response;
        }
        if (
            notif.metadata?.response &&
            typeof notif.metadata.response === 'string'
        ) {
            console.log(
                '[ChangelogCard] Found metadata.response:',
                notif.metadata.response,
            );
            return notif.metadata.response;
        }

        console.log('[ChangelogCard] No response message found');
        return null;
    };

    return (
        <div className="card changelog-card">
            <div className="card-header">
                <h2>Latest from T2-Base</h2>
            </div>
            <div className="card-content">
                {isLoading ? (
                    <div className="changelog-list">
                        {LOADING_PLACEHOLDER_ITEMS.map((item, index) => (
                            <div
                                key={item.id}
                                className="changelog-item changelog-item-placeholder"
                            >
                                <div className="changelog-timeline">
                                    {index > 0 && (
                                        <div className="changelog-timeline-line"></div>
                                    )}
                                </div>
                                <div className="changelog-content">
                                    <div className="changelog-time-placeholder"></div>
                                    <div className="changelog-message-placeholder"></div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : error ? (
                    <div className="changelog-error">
                        <p>Unable to load notifications</p>
                    </div>
                ) : (
                    <>
                        <div className="changelog-list">
                            {displayItems.map((item, index) => (
                                <div
                                    key={item.id}
                                    className={`changelog-item ${item.isPlaceholder ? 'changelog-item-placeholder' : ''}`}
                                >
                                    <div className="changelog-timeline">
                                        {index > 0 && (
                                            <div className="changelog-timeline-line"></div>
                                        )}
                                    </div>
                                    <div className="changelog-content">
                                        {item.isPlaceholder ? (
                                            <>
                                                <div className="changelog-time-placeholder"></div>
                                                <div className="changelog-message-placeholder"></div>
                                            </>
                                        ) : (
                                            <>
                                                <div className="changelog-time">
                                                    {item.created_at
                                                        ? formatTimeAgo(
                                                              item.created_at,
                                                          )
                                                        : ''}
                                                    {shouldShowNewBadge(
                                                        item,
                                                    ) && (
                                                        <span className="changelog-new-badge">
                                                            New
                                                        </span>
                                                    )}
                                                </div>
                                                <div
                                                    className="changelog-message"
                                                    {...(getResponseMessage(
                                                        item,
                                                    ) && {
                                                        'data-tooltip':
                                                            getResponseMessage(
                                                                item,
                                                            ),
                                                    })}
                                                >
                                                    {item.title || item.message}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="changelog-view-all">
                            <button
                                className="changelog-view-all-link"
                                onClick={() => router.push('/notifications')}
                            >
                                View Notifications →
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
