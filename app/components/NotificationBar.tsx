'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface Notification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  timestamp?: string;
  created_at?: string;
}

export default function NotificationBar() {
  const { session } = useAuth();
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
    console.log('[NotificationBar] Session:', session ? 'Available' : 'Not available');
    return () => {
      console.log('[NotificationBar] Component unmounted');
    };
  }, [session]);

  /**
   * Fetch notifications from API
   * Merges with existing notifications to preserve any that were added via events
   */
  const fetchNotifications = useCallback(async (mergeWithExisting = true, showLoading = false) => {
    if (!session?.access_token) {
      console.log('[NotificationBar] No session token, skipping fetch');
      return;
    }

    try {
      // Only show loading state if explicitly requested (e.g., initial load)
      if (showLoading) {
        setIsLoading(true);
      }
      const response = await fetch('/api/v1/notifications?limit=5&isRead=false', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        const result = await response.json();
        console.log('[NotificationBar] Fetched notifications response:', result);
        
        if (result.success && result.data && Array.isArray(result.data)) {
          const fetchedNotifications = result.data.map((n: any) => ({
            id: n.id,
            message: n.message,
            type: n.type || 'info',
            title: n.title,
            timestamp: n.created_at || n.timestamp,
            created_at: n.created_at,
          }));
          
          console.log('[NotificationBar] Processed notifications:', fetchedNotifications);
          
          // Merge with existing notifications if requested, otherwise replace
          if (mergeWithExisting) {
            setNotifications((prev) => {
              // Create a map of fetched notification IDs for quick lookup
              const fetchedIds = new Set(fetchedNotifications.map(n => n.id));
              
              // Keep existing notifications that aren't in the fetched list (they might be newly added via events)
              const existingNotInFetched = prev.filter(n => !fetchedIds.has(n.id));
              
              // Combine: fetched notifications first (most recent), then existing ones
              const merged = [...fetchedNotifications, ...existingNotInFetched];
              
              // Remove duplicates by ID (in case same notification exists in both)
              const unique = merged.filter((n, index, self) => 
                index === self.findIndex((t) => t.id === n.id)
              );
              
              console.log('[NotificationBar] Merged notifications:', unique.length);
              return unique;
            });
          } else {
            // Replace all notifications
            setNotifications(fetchedNotifications);
          }
          
          // Don't set visibility here - let the auto-hide effect handle it
          if (fetchedNotifications.length > 0) {
            console.log('[NotificationBar] ✅ Fetched', fetchedNotifications.length, 'notifications');
          } else {
            console.log('[NotificationBar] No notifications found');
          }
        } else {
          console.log('[NotificationBar] Response format issue:', {
            success: result.success,
            hasData: !!result.data,
            dataType: typeof result.data,
            data: result.data
          });
          // Don't clear notifications if merging, only if replacing
          if (!mergeWithExisting) {
            setNotifications([]);
          }
          // Visibility will be handled by auto-hide effect
        }
      } else {
        console.error('[NotificationBar] ❌ Failed to fetch notifications:', response.status, response.statusText);
        const errorText = await response.text().catch(() => 'Could not read error');
        console.error('[NotificationBar] Error response:', errorText);
        // Don't clear notifications on error if merging
        if (!mergeWithExisting) {
          setNotifications([]);
        }
        // Visibility will be handled by auto-hide effect
        setHasError(true);
      }
    } catch (error) {
      console.error('[NotificationBar] Error fetching notifications:', error);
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
  }, [session?.access_token]);

  /**
   * Mark notification as read
   */
  const markAsRead = useCallback(async (notificationId: string) => {
    if (!session?.access_token) return;

    try {
      await fetch(`/api/v1/notifications/${notificationId}/read`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  }, [session?.access_token]);

  // Track previous notification IDs to detect new notifications
  const prevNotificationIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef<boolean>(true);

  // Auto-hide notification bar after 10 seconds when new notifications arrive
  useEffect(() => {
    console.log('[NotificationBar] Auto-hide effect triggered, notifications:', notifications.length);
    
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

    const currentIds = new Set(notifications.map(n => n.id));
    const prevIds = prevNotificationIdsRef.current;
    
    // Check if there are any new notifications (IDs that weren't in previous set)
    // On initial load, treat all notifications as "new" to show them
    const isInitialLoad = isInitialLoadRef.current;
    const hasNewNotifications = isInitialLoad 
      ? notifications.length > 0 
      : notifications.some(n => !prevIds.has(n.id));
    
    console.log('[NotificationBar] Auto-hide effect:', {
      notificationCount: notifications.length,
      isInitialLoad,
      hasNewNotifications,
      currentIds: Array.from(currentIds),
      prevIds: Array.from(prevIds),
      isVisible
    });

    // If there are notifications and we have new ones, show the bar and set timer
    if (hasNewNotifications) {
      // IMPORTANT: Update prevNotificationIdsRef IMMEDIATELY to prevent showing again
      // This ensures that if the effect runs again with the same notifications, they won't be detected as "new"
      prevNotificationIdsRef.current = currentIds;
      
      // Mark that initial load is complete BEFORE showing (so it doesn't trigger again)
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
      
      // Get delay value (use stored delay from API or default to 10 seconds)
      const delay = notificationDelayRef.current;
      const delayInSeconds = delay / 1000;
      console.log(`[NotificationBar] ✅ New notification(s) detected, showing bar and setting auto-hide timer for ${delayInSeconds} seconds (${delay}ms)`);
      
      // Set timer to hide after the delay specified by API
      hideTimerRef.current = setTimeout(() => {
        console.log(`[NotificationBar] ⏰ Starting hide animation, will hide after animation completes (after ${delayInSeconds} seconds)`);
        setIsAnimating(true); // Trigger disappear animation
        
        // Hide after animation completes (300ms)
        setTimeout(() => {
          console.log(`[NotificationBar] ⏰ Auto-hiding notification bar after ${delayInSeconds} seconds`);
          setIsVisible(false);
          setIsAnimating(false);
          hideTimerRef.current = null;
        }, 300); // Animation duration
      }, delay); // Use delay from API
    } else {
      // No new notifications - update the ref to current IDs to prevent false positives
      // This ensures that if polling finds the same notifications, they won't trigger the bar again
      prevNotificationIdsRef.current = currentIds;
      
      // If notifications exist but none are new, don't change anything
      // Let the existing timer continue running if it exists
      // Don't show the bar again if it's already hidden
    }

    // Cleanup timer on unmount
    return () => {
      // Don't clear timer on re-render, only on unmount
      // The timer should continue running
    };
  }, [notifications]); // Trigger when notifications array changes

  // Fetch notifications on mount and when session changes
  useEffect(() => {
    if (session?.access_token) {
      console.log('[NotificationBar] Session available, fetching notifications...');
      // Reset initial load flag for new session
      isInitialLoadRef.current = true;
      prevNotificationIdsRef.current = new Set();
      // Reset visibility state
      setIsVisible(false);
      setIsAnimating(false);
      
      // Initial fetch with a small delay to ensure everything is ready
      // Show loading state only on initial fetch
      const initialTimeout = setTimeout(() => {
        fetchNotifications(false, true); // Replace on initial fetch, show loading
      }, 500);
      
      // Poll for new notifications every 5 seconds (reduced frequency)
      // Use merge mode to preserve notifications added via events
      // Don't show loading state during polling to avoid flickering
      const interval = setInterval(() => {
        fetchNotifications(true, false); // Merge on polling, no loading state
      }, 5000);

      return () => {
        clearTimeout(initialTimeout);
        clearInterval(interval);
      };
    } else {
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
  }, [session?.access_token]); // Only depend on session token, not fetchNotifications

  // Listen for restart event to add notification directly from API response
  useEffect(() => {
    if (!session?.access_token) return;

    const handleRestart = (event: Event) => {
      const customEvent = event as CustomEvent;
      const notificationData = customEvent.detail?.notification;
      const delay = customEvent.detail?.delay;
      
      if (notificationData) {
        console.log('[NotificationBar] System restarted event received with notification:', notificationData, 'delay:', delay);
        
        // Store delay value from API (default to 10 seconds if not provided)
        if (delay && typeof delay === 'number') {
          notificationDelayRef.current = delay;
          console.log('[NotificationBar] Using delay from API:', delay, 'ms');
        } else {
          notificationDelayRef.current = 10000; // Default to 10 seconds
          console.log('[NotificationBar] Using default delay: 10000ms');
        }
        
        // Add notification directly to state immediately
        const newNotification: Notification = {
          id: notificationData.id,
          message: notificationData.message,
          type: notificationData.type || 'success',
          title: notificationData.title,
          timestamp: notificationData.created_at || notificationData.timestamp,
          created_at: notificationData.created_at,
        };
        
        // Add notification directly to state immediately
        setNotifications((prev) => {
          // Check if notification already exists to avoid duplicates
          const exists = prev.some(n => n.id === newNotification.id);
          if (exists) {
            console.log('[NotificationBar] Notification already exists, updating position');
            // Update existing notification and move to front
            const filtered = prev.filter(n => n.id !== newNotification.id);
            return [newNotification, ...filtered];
          }
          
          // Add new notification at the beginning of the array
          console.log('[NotificationBar] ✅ Adding notification to state immediately');
          const updated = [newNotification, ...prev];
          console.log('[NotificationBar] Updated notifications count:', updated.length);
          return updated;
        });
        
        // Visibility will be handled by the auto-hide effect when notifications change
        
        // Also trigger a fetch to sync with backend (but merge to preserve this notification)
        // Don't show loading state since we already have the notification
        setTimeout(() => {
          fetchNotifications(true, false);
        }, 1000);
      } else {
        console.log('[NotificationBar] System restarted event received but no notification data');
        // Fallback: fetch notifications if no notification data provided
        fetchNotifications(true, false);
      }
    };

    // Listen for custom restart event
    window.addEventListener('system-restarted', handleRestart);

    return () => {
      window.removeEventListener('system-restarted', handleRestart);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token, fetchNotifications]); // Include fetchNotifications in deps

  const handleClose = async (id: string) => {
    // Mark as read when closing
    await markAsRead(id);
    
    setNotifications((prev) => {
      const updated = prev.filter((n) => n.id !== id);
      // Visibility will be handled by the auto-hide effect
      return updated;
    });
  };

  // Debug: Log render state
  useEffect(() => {
    if (notifications.length > 0 || isVisible) {
      console.log('[NotificationBar] 🔔 Render state:', {
        isVisible,
        notificationsCount: notifications.length,
        isLoading,
        hasError,
        hasSession: !!session?.access_token,
        notifications: notifications.map(n => ({ id: n.id, message: n.message, type: n.type }))
      });
    }
  }, [isVisible, notifications.length, isLoading, hasError, session?.access_token]); // Removed notifications array from deps

  // Render the notification bar - always render the container, show notifications if available
  // Only show the bar when user is authenticated
  if (!session?.access_token) {
    return null;
  }

  console.log('[NotificationBar] 🎨 Rendering notification bar with', notifications.length, 'notifications');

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
        zIndex: 99
      }}
    >
      <div className="notification-bar-container">
        {isLoading ? (
          <div className="notification-item" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '0.625rem 1rem' }}>
            <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Loading notifications...</span>
          </div>
        ) : notifications.length > 0 ? (
          notifications.map((notification) => (
            <div
              key={notification.id}
              className={`notification-item notification-${notification.type}`}
              style={{ display: 'flex' }}
            >
              <div className="notification-content">
                {notification.title && (
                  <span className="notification-title" style={{ fontWeight: 600, marginRight: '0.5rem' }}>
                    {notification.title}:
                  </span>
                )}
                <span className="notification-message">
                  {notification.message}
                </span>
              </div>
              <button
                className="notification-close"
                onClick={() => handleClose(notification.id)}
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
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          ))
        ) : (
          // Show empty state when no notifications are available
          <div className="notification-item notification-info" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '0.625rem 1rem' }}>
            <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>No notifications available</span>
          </div>
        )}
      </div>
    </div>
  );
}

