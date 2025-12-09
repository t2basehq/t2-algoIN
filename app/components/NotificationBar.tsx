'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { useWebSocket } from '../contexts/WebSocketContext';

interface Notification {
    id: string;
    message: string;
    type: 'info' | 'success' | 'warning' | 'error';
    title?: string;
    timestamp?: string;
    created_at?: string;
    hasDelay?: boolean; // Track if notification has auto-hide delay
    redirectRoute?: string | null; // Optional route to redirect when notification is clicked
    // Fields for full message from API
    message_response?: string;
    response_message?: string;
    response?: string;
    api_response?: string;
    responseMessage?: string;
}

export default function NotificationBar() {
    const { session } = useAuth();
    const { socket } = useWebSocket();
    const router = useRouter();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [isVisible, setIsVisible] = useState(false);
    const [isAnimating, setIsAnimating] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [hasError, setHasError] = useState(false);

    // Timer reference for auto-hiding the notification bar
    const hideTimerRef = useRef<NodeJS.Timeout | null>(null);
    // Store delay value from API (in milliseconds)
    const notificationDelayRef = useRef<number>(10000); // Default to 10 seconds

    // Debug: Log component mount
    useEffect(() => {
        console.log('[NotificationBar] ✅ Component mounted');
        console.log(
            '[NotificationBar] Session:',
            session ? 'Available' : 'Not available',
        );
        return () => {
            console.log('[NotificationBar] Component unmounted');
        };
    }, [session]);

    /**
     * Fetch notifications from API
     * Merges with existing notifications to preserve any that were added via events
     */
    const fetchNotifications = useCallback(
        async (mergeWithExisting = true, showLoading = false) => {
            if (!session?.access_token) {
                console.log(
                    '[NotificationBar] No session token, skipping fetch',
                );
                return;
            }

            try {
                // Only show loading state if explicitly requested (e.g., initial load)
                if (showLoading) {
                    setIsLoading(true);
                }
                const response = await fetch(
                    '/api/v1/notifications?limit=5&isRead=false',
                    {
                        method: 'GET',
                        headers: {
                            Authorization: `Bearer ${session.access_token}`,
                            'Content-Type': 'application/json',
                        },
                    },
                );

                if (response.ok) {
                    const result = await response.json();
                    console.log(
                        '[NotificationBar] Fetched notifications response:',
                        result,
                    );

                    if (
                        result.success &&
                        result.data &&
                        Array.isArray(result.data)
                    ) {
                        const fetchedNotifications = result.data.map(
                            (n: any) => ({
                                id: n.id,
                                message: n.message,
                                type: n.type || 'info',
                                title: n.title,
                                timestamp: n.created_at || n.timestamp,
                                created_at: n.created_at,
                                hasDelay: false, // Notifications from database don't have delay by default
                                redirectRoute:
                                    n.metadata?.redirectRoute ||
                                    n.redirectRoute ||
                                    null, // Extract redirectRoute from metadata or direct field
                                // Preserve all response message fields from API
                                message_response: n.message_response,
                                response_message: n.response_message,
                                response: n.response,
                                api_response: n.api_response,
                                responseMessage: n.responseMessage,
                            }),
                        );

                        console.log(
                            '[NotificationBar] Processed notifications:',
                            fetchedNotifications,
                        );

                        // Merge with existing notifications if requested, otherwise replace
                        if (mergeWithExisting) {
                            setNotifications((prev) => {
                                // Create a map of fetched notification IDs for quick lookup
                                const fetchedIds = new Set(
                                    fetchedNotifications.map((n) => n.id),
                                );

                                // Keep existing notifications that aren't in the fetched list (they might be newly added via events)
                                // Preserve their hasDelay property
                                const existingNotInFetched = prev.filter(
                                    (n) => !fetchedIds.has(n.id),
                                );

                                // Combine: fetched notifications first (most recent), then existing ones
                                const merged = [
                                    ...fetchedNotifications,
                                    ...existingNotInFetched,
                                ];

                                // Remove duplicates by ID (in case same notification exists in both)
                                // When merging, prefer existing notification's hasDelay if it exists
                                const unique = merged.filter(
                                    (n, index, self) => {
                                        const firstIndex = self.findIndex(
                                            (t) => t.id === n.id,
                                        );
                                        if (firstIndex !== index) {
                                            // Duplicate found - merge hasDelay property (prefer true if either has it)
                                            const existing = self[firstIndex];
                                            if (
                                                existing.hasDelay === true ||
                                                n.hasDelay === true
                                            ) {
                                                existing.hasDelay = true;
                                            } else if (
                                                existing.hasDelay === false ||
                                                n.hasDelay === false
                                            ) {
                                                existing.hasDelay = false;
                                            }
                                            return false; // Remove this duplicate
                                        }
                                        return true;
                                    },
                                );

                                console.log(
                                    '[NotificationBar] Merged notifications:',
                                    unique.length,
                                );
                                return unique;
                            });
                        } else {
                            // Replace all notifications
                            setNotifications(fetchedNotifications);
                        }

                        // Ensure visibility is set when notifications are fetched
                        // The auto-hide effect will handle showing/hiding based on notification properties
                        if (fetchedNotifications.length > 0) {
                            console.log(
                                '[NotificationBar] ✅ Fetched',
                                fetchedNotifications.length,
                                'notifications',
                            );
                            // The auto-hide effect will detect these as new notifications (since isInitialLoad is true)
                            // and will show them automatically
                        } else {
                            console.log(
                                '[NotificationBar] No notifications found',
                            );
                            // If no notifications, ensure bar is hidden
                            setIsVisible(false);
                        }
                    } else {
                        console.log(
                            '[NotificationBar] Response format issue:',
                            {
                                success: result.success,
                                hasData: !!result.data,
                                dataType: typeof result.data,
                                data: result.data,
                            },
                        );
                        // Don't clear notifications if merging, only if replacing
                        if (!mergeWithExisting) {
                            setNotifications([]);
                        }
                        // Visibility will be handled by auto-hide effect
                    }
                } else {
                    console.error(
                        '[NotificationBar] ❌ Failed to fetch notifications:',
                        response.status,
                        response.statusText,
                    );
                    const errorText = await response
                        .text()
                        .catch(() => 'Could not read error');
                    console.error(
                        '[NotificationBar] Error response:',
                        errorText,
                    );
                    // Don't clear notifications on error if merging
                    if (!mergeWithExisting) {
                        setNotifications([]);
                    }
                    // Visibility will be handled by auto-hide effect
                    setHasError(true);
                }
            } catch (error) {
                console.error(
                    '[NotificationBar] Error fetching notifications:',
                    error,
                );
                setHasError(true);
                // Don't clear notifications on error if merging
                if (!mergeWithExisting) {
                    setNotifications([]);
                }
                // Visibility will be handled by auto-hide effect
            } finally {
                // Only reset loading state if it was set
                if (showLoading) {
                    setIsLoading(false);
                }
            }
        },
        [session?.access_token],
    );

    /**
     * Mark notification as read
     */
    const markAsRead = useCallback(
        async (notificationId: string) => {
            if (!session?.access_token) return;

            try {
                await fetch(`/api/v1/notifications/${notificationId}/read`, {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json',
                    },
                });
            } catch (error) {
                console.error('Error marking notification as read:', error);
            }
        },
        [session?.access_token],
    );

    // Track previous notification IDs to detect new notifications
    const prevNotificationIdsRef = useRef<Set<string>>(new Set());
    const isInitialLoadRef = useRef<boolean>(true);

    // Auto-hide notification bar after 10 seconds when new notifications arrive
    useEffect(() => {
        console.log(
            '[NotificationBar] Auto-hide effect triggered, notifications:',
            notifications.length,
        );

        // Skip if no notifications
        if (notifications.length === 0) {
            if (hideTimerRef.current) {
                clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }
            setIsVisible(false);
            setIsAnimating(false);
            prevNotificationIdsRef.current = new Set();
            return;
        }

        const currentIds = new Set(notifications.map((n) => n.id));
        const prevIds = prevNotificationIdsRef.current;

        // Check if there are any new notifications (IDs that weren't in previous set)
        // On initial load, treat all notifications as "new" to show them
        const isInitialLoad = isInitialLoadRef.current;
        const hasNewNotifications = isInitialLoad
            ? notifications.length > 0
            : notifications.some((n) => !prevIds.has(n.id));

        console.log('[NotificationBar] Auto-hide effect:', {
            notificationCount: notifications.length,
            isInitialLoad,
            hasNewNotifications,
            currentIds: Array.from(currentIds),
            prevIds: Array.from(prevIds),
            isVisible,
        });

        // If there are notifications and we have new ones, show the bar and set timer
        // OR if it's initial load and we have notifications, show them
        if (
            hasNewNotifications ||
            (isInitialLoad && notifications.length > 0)
        ) {
            // IMPORTANT: Update prevNotificationIdsRef IMMEDIATELY to prevent showing again
            // This ensures that if the effect runs again with the same notifications, they won't be detected as "new"
            prevNotificationIdsRef.current = currentIds;

            // Mark that initial load is complete AFTER showing (so notifications are shown on initial load)
            if (isInitialLoad) {
                isInitialLoadRef.current = false;
            }

            // Clear any existing timer before setting a new one
            if (hideTimerRef.current) {
                console.log('[NotificationBar] Clearing existing timer');
                clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }

            // Show the bar (appear animation happens automatically via CSS)
            setIsVisible(true);
            setIsAnimating(false); // Reset animation state for new appearance

            // Check if any of the new notifications have delay (should auto-hide)
            const newNotifications = notifications.filter(
                (n) => !prevIds.has(n.id),
            );
            const hasNotificationsWithDelay = newNotifications.some(
                (n) => n.hasDelay === true,
            );
            const hasNotificationsWithoutDelay = newNotifications.some(
                (n) => n.hasDelay === false,
            );

            // Check if there are any notifications without delay in the entire list
            const hasAnyNoDelayNotifications = notifications.some(
                (n) => n.hasDelay === false,
            );

            // Only set auto-hide timer if ALL notifications have delay (or delay is true)
            // If any notification doesn't have delay, don't auto-hide (stay visible)
            if (hasNotificationsWithDelay && !hasAnyNoDelayNotifications) {
                // Get delay value (use stored delay from API or default to 10 seconds)
                const delay = notificationDelayRef.current;
                const delayInSeconds = delay / 1000;
                console.log(
                    `[NotificationBar] ✅ New notification(s) with delay detected, showing bar and setting auto-hide timer for ${delayInSeconds} seconds (${delay}ms)`,
                );

                // Set timer to hide after the delay specified by API
                hideTimerRef.current = setTimeout(() => {
                    // Before hiding, check current notifications state
                    // Don't hide if there are notifications without delay
                    setNotifications((current) => {
                        const stillHasNoDelayNotifications = current.some(
                            (n) => n.hasDelay === false,
                        );
                        if (stillHasNoDelayNotifications) {
                            console.log(
                                '[NotificationBar] ⏰ Skipping auto-hide - notifications without delay are present',
                            );
                            // Clear timer since we're not hiding
                            if (hideTimerRef.current) {
                                clearTimeout(hideTimerRef.current);
                                hideTimerRef.current = null;
                            }
                            return current; // Don't change state
                        }

                        // All notifications have delay, proceed with hide animation
                        console.log(
                            `[NotificationBar] ⏰ Starting hide animation, will hide after animation completes (after ${delayInSeconds} seconds)`,
                        );
                        setIsAnimating(true); // Trigger disappear animation

                        // Hide after animation completes (300ms)
                        setTimeout(() => {
                            console.log(
                                `[NotificationBar] ⏰ Auto-hiding notification bar after ${delayInSeconds} seconds`,
                            );
                            setIsVisible(false);
                            setIsAnimating(false);
                            hideTimerRef.current = null;
                        }, 300); // Animation duration

                        return current; // Return current state (no change needed)
                    });
                }, delay); // Use delay from API
            } else {
                // Has notifications without delay - don't auto-hide
                if (hasNotificationsWithoutDelay) {
                    console.log(
                        '[NotificationBar] ✅ New notification(s) without delay detected, showing bar (will stay until manually closed)',
                    );
                } else {
                    console.log(
                        '[NotificationBar] ✅ New notification(s) detected, showing bar (no auto-hide - mixed or no delay info)',
                    );
                }
                // Clear any existing timer since we don't want to auto-hide
                if (hideTimerRef.current) {
                    clearTimeout(hideTimerRef.current);
                    hideTimerRef.current = null;
                }
            }
        } else {
            // No new notifications - update the ref to current IDs to prevent false positives
            // This ensures that if polling finds the same notifications, they won't trigger the bar again
            prevNotificationIdsRef.current = currentIds;

            // If notifications exist but none are new, ensure visibility is maintained
            // This is important when navigating back to the page - existing notifications should still be visible
            if (notifications.length > 0 && !isVisible) {
                console.log(
                    '[NotificationBar] Notifications exist but bar is hidden, showing it',
                );
                setIsVisible(true);
                setIsAnimating(false);
            }

            // If notifications exist but none are new, don't change anything
            // Let the existing timer continue running if it exists
        }

        // Cleanup timer on unmount
        return () => {
            // Don't clear timer on re-render, only on unmount
            // The timer should continue running
        };
    }, [notifications]); // Trigger when notifications array changes

    // Note: NotificationBar no longer polls for database notifications
    // Database notifications are only fetched on the /notifications page
    // This component only shows real-time notifications from:
    // - WebSocket events (TP1/TP2 hits)
    // - API error responses (via api-notification events)
    useEffect(() => {
        if (!session?.access_token) {
            console.log('[NotificationBar] No session, clearing notifications');
            // Clear notifications if session is lost
            setNotifications([]);
            setIsVisible(false);
            setIsAnimating(false);
            // Clear hide timer and reset flags
            if (hideTimerRef.current) {
                clearTimeout(hideTimerRef.current);
                hideTimerRef.current = null;
            }
            isInitialLoadRef.current = true;
            prevNotificationIdsRef.current = new Set();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.access_token]);

    // Listen for API notification events (from positions API, etc.)
    useEffect(() => {
        if (!session?.access_token) {
            console.log(
                '[NotificationBar] No session, skipping API notification listener',
            );
            return;
        }

        console.log(
            '[NotificationBar] Setting up API notification event listener',
        );

        const handleApiNotification = (event: Event) => {
            console.log(
                '[NotificationBar] 🔔 API notification event received:',
                event,
            );
            const customEvent = event as CustomEvent;
            const notificationData = customEvent.detail?.notification;
            const source = customEvent.detail?.source || 'unknown';

            console.log('[NotificationBar] Event detail:', customEvent.detail);
            console.log(
                '[NotificationBar] Notification data:',
                notificationData,
            );
            console.log('[NotificationBar] Source:', source);

            if (notificationData) {
                console.log(
                    '[NotificationBar] ✅ Processing API notification:',
                    notificationData,
                );

                // Generate a unique ID if not provided
                const notificationId =
                    notificationData.id ||
                    `api-notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

                console.log(
                    '[NotificationBar] Generated notification ID:',
                    notificationId,
                );

                // Add notification directly to state immediately
                // Mark as NO delay since it came from API error response (no delay field)
                const newNotification: Notification = {
                    id: notificationId,
                    message:
                        notificationData.message || 'Notification received',
                    type: notificationData.type || 'error',
                    title: notificationData.title,
                    timestamp:
                        notificationData.created_at ||
                        notificationData.timestamp ||
                        new Date().toISOString(),
                    created_at:
                        notificationData.created_at ||
                        notificationData.timestamp,
                    hasDelay: false, // API error notifications don't have delay - stay until closed
                    redirectRoute: notificationData.redirectRoute || null, // Preserve redirect route from API
                    // Preserve all response message fields from API
                    message_response: notificationData.message_response,
                    response_message: notificationData.response_message,
                    response: notificationData.response,
                    api_response: notificationData.api_response,
                    responseMessage: notificationData.responseMessage,
                };

                console.log(
                    '[NotificationBar] Created notification object:',
                    newNotification,
                );

                // Add notification directly to state immediately
                setNotifications((prev) => {
                    console.log(
                        '[NotificationBar] Current notifications count:',
                        prev.length,
                    );

                    // Check if notification already exists to avoid duplicates
                    const exists = prev.some(
                        (n) =>
                            n.id === newNotification.id ||
                            (n.message === newNotification.message &&
                                n.title === newNotification.title),
                    );

                    if (exists) {
                        console.log(
                            '[NotificationBar] ⚠️ API notification already exists, skipping',
                        );
                        return prev;
                    }

                    // Add new notification at the beginning of the array
                    console.log(
                        '[NotificationBar] ✅ Adding API notification to state (no auto-hide)',
                    );
                    const updated = [newNotification, ...prev];
                    console.log(
                        '[NotificationBar] Updated notifications count:',
                        updated.length,
                    );
                    return updated;
                });

                // Show the bar immediately (no auto-hide for notifications without delay)
                console.log('[NotificationBar] Setting visibility to true');
                setIsVisible(true);
                setIsAnimating(false);
            } else {
                console.warn(
                    '[NotificationBar] ⚠️ API notification event received but notification data is missing',
                );
                console.warn(
                    '[NotificationBar] Event detail:',
                    customEvent.detail,
                );
            }
        };

        // Listen for API notification event
        console.log(
            '[NotificationBar] Adding event listener for api-notification',
        );
        window.addEventListener('api-notification', handleApiNotification);

        return () => {
            console.log(
                '[NotificationBar] Removing API notification event listener',
            );
            window.removeEventListener(
                'api-notification',
                handleApiNotification,
            );
        };
    }, [session?.access_token]);

    // Listen for system-restarted event (from kill switch restart)
    useEffect(() => {
        if (!session?.access_token) {
            return;
        }

        console.log(
            '[NotificationBar] Setting up system-restarted event listener',
        );

        const handleSystemRestarted = (event: Event) => {
            console.log(
                '[NotificationBar] 🔔 System restarted event received:',
                event,
            );
            const customEvent = event as CustomEvent;
            const notificationData = customEvent.detail?.notification;
            const delay = customEvent.detail?.delay || 10000;

            console.log('[NotificationBar] Event detail:', customEvent.detail);
            console.log(
                '[NotificationBar] Notification data:',
                notificationData,
            );
            console.log('[NotificationBar] Delay:', delay);

            if (notificationData) {
                console.log(
                    '[NotificationBar] ✅ Processing system-restarted notification:',
                    notificationData,
                );

                // Use notification ID from API or generate one
                const notificationId =
                    notificationData.id ||
                    `system-restart-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

                console.log(
                    '[NotificationBar] Notification ID:',
                    notificationId,
                );

                // Create notification with delay from API
                const newNotification: Notification = {
                    id: notificationId,
                    message:
                        notificationData.message ||
                        'System restarted successfully',
                    type: notificationData.type || 'success',
                    title: notificationData.title || 'System Restarted',
                    timestamp:
                        notificationData.created_at ||
                        notificationData.timestamp ||
                        customEvent.detail?.timestamp ||
                        new Date().toISOString(),
                    created_at:
                        notificationData.created_at ||
                        notificationData.timestamp,
                    hasDelay: true, // System restart notifications have auto-hide delay
                    redirectRoute: notificationData.redirectRoute || null,
                    // Preserve all response message fields from API
                    message_response: notificationData.message_response,
                    response_message: notificationData.response_message,
                    response: notificationData.response,
                    api_response: notificationData.api_response,
                    responseMessage: notificationData.responseMessage,
                };

                // Store delay value for auto-hide
                notificationDelayRef.current = delay;

                console.log(
                    '[NotificationBar] Created notification object:',
                    newNotification,
                );

                // Add notification to state
                setNotifications((prev) => {
                    console.log(
                        '[NotificationBar] Current notifications count:',
                        prev.length,
                    );

                    // Check if notification already exists to avoid duplicates
                    const exists = prev.some(
                        (n) =>
                            n.id === newNotification.id ||
                            (n.message === newNotification.message &&
                                n.title === newNotification.title),
                    );

                    if (exists) {
                        console.log(
                            '[NotificationBar] ⚠️ System restart notification already exists, skipping',
                        );
                        return prev;
                    }

                    // Add new notification at the beginning of the array
                    console.log(
                        '[NotificationBar] ✅ Adding system restart notification to state',
                    );
                    const updated = [newNotification, ...prev];
                    console.log(
                        '[NotificationBar] Updated notifications count:',
                        updated.length,
                    );
                    return updated;
                });

                // Show the bar immediately
                console.log('[NotificationBar] Setting visibility to true');
                setIsVisible(true);
                setIsAnimating(false);
            } else {
                console.warn(
                    '[NotificationBar] ⚠️ System restarted event received but notification data is missing',
                );
                console.warn(
                    '[NotificationBar] Event detail:',
                    customEvent.detail,
                );
            }
        };

        // Listen for system-restarted event
        console.log(
            '[NotificationBar] Adding event listener for system-restarted',
        );
        window.addEventListener('system-restarted', handleSystemRestarted);

        return () => {
            console.log(
                '[NotificationBar] Removing system-restarted event listener',
            );
            window.removeEventListener(
                'system-restarted',
                handleSystemRestarted,
            );
        };
    }, [session?.access_token]);

    // Listen for TP1 hit WebSocket events using global WebSocket
    useEffect(() => {
        if (!session?.access_token || !socket) {
            return;
        }

        console.log(
            '[NotificationBar] Setting up WebSocket listeners for TP1/TP2 events',
        );

        // Listen for TP1 hit events
        socket.on(
            'tp1-hit',
            (data: {
                orderId: string;
                spotPrice: number;
                swingValue: number;
                tradingSymbol?: string;
                message: string;
                timestamp: string;
            }) => {
                console.log('[NotificationBar] TP1 hit event received:', data);

                // Create notification with 15-second stable display
                const notificationId = `tp1-hit-${data.orderId}-${Date.now()}`;
                const newNotification: Notification = {
                    id: notificationId,
                    message: data.message, // Message already formatted in backend
                    type: 'success',
                    title: 'TP1 Hit',
                    timestamp: data.timestamp,
                    created_at: data.timestamp,
                    hasDelay: false, // Set to false so auto-hide effect doesn't interfere - we handle timeout manually
                };

                // Add notification to state
                setNotifications((prev) => {
                    // Check if notification already exists
                    const exists = prev.some((n) => n.id === notificationId);
                    if (exists) {
                        return prev;
                    }
                    return [newNotification, ...prev];
                });

                // Show the notification bar
                setIsVisible(true);
                setIsAnimating(false);

                // Auto-hide after 15 seconds - stable display, won't be cleared by other effects
                // Use a separate timeout that won't interfere with the auto-hide effect
                const tp1TimeoutId = setTimeout(() => {
                    setNotifications((prev) => {
                        const filtered = prev.filter(
                            (n) => n.id !== notificationId,
                        );
                        // Hide bar if no more notifications
                        if (filtered.length === 0) {
                            setIsVisible(false);
                        }
                        return filtered;
                    });
                }, 15000); // 15 seconds stable display
            },
        );

        // Listen for TP2 hit events
        socket.on(
            'tp2-hit',
            (data: {
                orderId: string;
                spotPrice: number;
                orderSecurityPrice?: number | null;
                swingValue: number;
                tradingSymbol?: string;
                message: string;
                timestamp: string;
            }) => {
                console.log('[NotificationBar] TP2 hit event received:', data);

                // Create notification with 15-second stable display
                const notificationId = `tp2-hit-${data.orderId}-${Date.now()}`;
                const newNotification: Notification = {
                    id: notificationId,
                    message: data.message, // Message already formatted in backend
                    type: 'success',
                    title: 'TP2 Hit',
                    timestamp: data.timestamp,
                    created_at: data.timestamp,
                    hasDelay: false, // Set to false so auto-hide effect doesn't interfere - we handle timeout manually
                };

                // Add notification to state
                setNotifications((prev) => {
                    // Check if notification already exists
                    const exists = prev.some((n) => n.id === notificationId);
                    if (exists) {
                        return prev;
                    }
                    return [newNotification, ...prev];
                });

                // Show the notification bar
                setIsVisible(true);
                setIsAnimating(false);

                // Auto-hide after 15 seconds - stable display, won't be cleared by other effects
                const tp2TimeoutId = setTimeout(() => {
                    setNotifications((prev) => {
                        const filtered = prev.filter(
                            (n) => n.id !== notificationId,
                        );
                        // Hide bar if no more notifications
                        if (filtered.length === 0) {
                            setIsVisible(false);
                        }
                        return filtered;
                    });
                }, 15000); // 15 seconds stable display
            },
        );

        return () => {
            // Don't disconnect - socket is shared globally
            // Just remove listeners
            if (socket) {
                socket.off('tp1-hit');
                socket.off('tp2-hit');
            }
        };
    }, [session?.access_token, socket]);

    const handleClose = async (id: string) => {
        // Mark as read when closing
        await markAsRead(id);

        setNotifications((prev) => {
            const updated = prev.filter((n) => n.id !== id);
            // Visibility will be handled by the auto-hide effect
            return updated;
        });
    };

    const handleNotificationClick = useCallback(
        (notification: Notification) => {
            // If notification has a redirect route, navigate to it
            if (notification.redirectRoute) {
                console.log(
                    `[NotificationBar] Redirecting to: ${notification.redirectRoute}`,
                );
                router.push(notification.redirectRoute);
                // Optionally mark as read when redirecting
                markAsRead(notification.id);
            }
        },
        [router],
    );

    /**
     * Extract full response message from notification
     * Checks various possible field names for the full message from API
     */
    const getFullMessage = useCallback(
        (notification: Notification): string | null => {
            // Check main object fields first (not metadata)
            // Common field names for response message in the main notification object
            if (
                notification.message_response &&
                typeof notification.message_response === 'string'
            ) {
                return notification.message_response;
            }
            if (
                notification.response_message &&
                typeof notification.response_message === 'string'
            ) {
                return notification.response_message;
            }
            if (
                notification.response &&
                typeof notification.response === 'string'
            ) {
                return notification.response;
            }
            if (
                notification.api_response &&
                typeof notification.api_response === 'string'
            ) {
                return notification.api_response;
            }
            if (
                notification.responseMessage &&
                typeof notification.responseMessage === 'string'
            ) {
                return notification.responseMessage;
            }
            // If no response field found, return the regular message
            return notification.message;
        },
        [],
    );

    // Debug: Log render state
    useEffect(() => {
        if (notifications.length > 0 || isVisible) {
            console.log('[NotificationBar] 🔔 Render state:', {
                isVisible,
                notificationsCount: notifications.length,
                isLoading,
                hasError,
                hasSession: !!session?.access_token,
                notifications: notifications.map((n) => ({
                    id: n.id,
                    message: n.message,
                    type: n.type,
                })),
            });
        }
    }, [
        isVisible,
        notifications.length,
        isLoading,
        hasError,
        session?.access_token,
    ]); // Removed notifications array from deps

    // Render the notification bar - always render the container, show notifications if available
    // Only show the bar when user is authenticated
    if (!session?.access_token) {
        return null;
    }

    // Don't render anything if not visible
    if (!isVisible) {
        return null;
    }

    return (
        <div
            className={`notification-bar ${isAnimating ? 'notification-bar-animating' : ''}`}
            style={{
                display: 'block',
                visibility: 'visible',
                position: 'relative',
                width: '100%',
                zIndex: 99,
            }}
        >
            <div className="notification-bar-container">
                {isLoading ? (
                    <div
                        className="notification-item"
                        style={{
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            padding: '0.625rem 1rem',
                        }}
                    >
                        <span
                            style={{
                                fontSize: '0.875rem',
                                color: 'var(--text-secondary)',
                            }}
                        >
                            Loading notifications...
                        </span>
                    </div>
                ) : notifications.length > 0 ? (
                    notifications.map((notification) => {
                        const fullMessage = getFullMessage(notification);
                        // Show tooltip if there's a full message available (from API response fields)
                        // or if the full message is different from the displayed message
                        const hasFullMessage =
                            fullMessage &&
                            (notification.message_response ||
                                notification.response_message ||
                                notification.response ||
                                notification.api_response ||
                                notification.responseMessage ||
                                fullMessage !== notification.message);

                        return (
                            <div
                                key={notification.id}
                                className={`notification-item notification-${notification.type} ${notification.redirectRoute ? 'notification-clickable' : ''} ${hasFullMessage ? 'notification-with-tooltip' : ''}`}
                                style={{
                                    display: 'flex',
                                    cursor: notification.redirectRoute
                                        ? 'pointer'
                                        : 'default',
                                    alignItems: 'center',
                                    position: 'relative',
                                }}
                                onClick={() =>
                                    handleNotificationClick(notification)
                                }
                            >
                                <div
                                    className="notification-content"
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flex: 1,
                                        textAlign: 'center',
                                        width: '100%',
                                    }}
                                >
                                    {notification.title && (
                                        <span
                                            className="notification-title"
                                            style={{
                                                fontWeight: 600,
                                                marginRight: '0.5rem',
                                            }}
                                        >
                                            {notification.title}:
                                        </span>
                                    )}
                                    <span
                                        className="notification-message"
                                        style={{ textAlign: 'center' }}
                                        data-tooltip={
                                            hasFullMessage
                                                ? fullMessage
                                                : undefined
                                        }
                                    >
                                        {notification.message}
                                        {notification.redirectRoute && (
                                            <span
                                                style={{
                                                    marginLeft: '0.75rem',
                                                    fontSize: '0.875rem',
                                                    color: '#3b82f6',
                                                    fontWeight: 600,
                                                    textDecoration: 'underline',
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                → Click here to go to{' '}
                                                {notification.redirectRoute}
                                            </span>
                                        )}
                                    </span>
                                </div>
                                <button
                                    className="notification-close"
                                    style={{
                                        position: 'absolute',
                                        right: '0.5rem',
                                        top: '50%',
                                        transform: 'translateY(-50%)',
                                    }}
                                    onClick={(e) => {
                                        e.stopPropagation(); // Prevent triggering notification click
                                        handleClose(notification.id);
                                    }}
                                    aria-label="Close notification"
                                >
                                    <svg
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <line
                                            x1="18"
                                            y1="6"
                                            x2="6"
                                            y2="18"
                                        ></line>
                                        <line
                                            x1="6"
                                            y1="6"
                                            x2="18"
                                            y2="18"
                                        ></line>
                                    </svg>
                                </button>
                            </div>
                        );
                    })
                ) : (
                    // Show empty state when no notifications are available
                    <div
                        className="notification-item notification-info"
                        style={{
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            padding: '0.625rem 1rem',
                        }}
                    >
                        <span
                            style={{
                                fontSize: '0.875rem',
                                color: 'var(--text-secondary)',
                            }}
                        >
                            No notifications available
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
