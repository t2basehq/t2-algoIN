'use client';

/**
 * API Utility Functions
 * Common utilities for handling API responses and notifications
 */

interface ApiResponse {
  success?: boolean;
  data?: any;
  error?: any;
  notification?: any;
  [key: string]: any;
}

/**
 * Extracts notification from API response (both success and error responses)
 * Dispatches event to NotificationBar if notification is found
 * 
 * @param responseData - The API response data (parsed JSON)
 * @param source - Source identifier for the API call (e.g., 'portfolio-api', 'orders-api')
 * @returns The notification object if found, null otherwise
 */
export function extractAndDispatchNotification(
  responseData: ApiResponse | null | undefined,
  source: string = 'api'
): any | null {
  if (!responseData) {
    return null;
  }

  // Check for notification in multiple possible locations:
  // 1. Root level: responseData.notification
  // 2. Nested in error: responseData.error.notification
  // 3. Direct error object (if error itself is the notification)
  let notification = null;
  
  if (responseData.notification) {
    notification = responseData.notification;
  } else if (responseData.error) {
    if (typeof responseData.error === 'object' && responseData.error.notification) {
      notification = responseData.error.notification;
    } else if (typeof responseData.error === 'object' && responseData.error.message && responseData.error.type) {
      // Sometimes the error itself might be structured like a notification
      const errorObj = responseData.error;
      if (errorObj.message && errorObj.type) {
        notification = {
          message: errorObj.message,
          type: errorObj.type,
          title: errorObj.title || 'Error',
        };
      }
    }
  }

  if (notification) {
    // Ensure notification has required fields
    const notificationToDispatch = {
      id: notification.id || `api-notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      message: notification.message || 'Notification',
      type: notification.type || 'info',
      title: notification.title,
      created_at: notification.created_at || notification.timestamp || new Date().toISOString(),
      timestamp: notification.timestamp || notification.created_at || new Date().toISOString(),
      redirectRoute: notification.redirectRoute || null, // Preserve redirect route if present
    };
    
    // Dispatch event to NotificationBar
    if (typeof window !== 'undefined') {
      const event = new CustomEvent('api-notification', {
        detail: {
          notification: notificationToDispatch,
          source: source,
          timestamp: new Date().toISOString(),
        }
      });
      
      window.dispatchEvent(event);
      return notificationToDispatch;
    }
  }

  return null;
}

/**
 * Checks if a response object has a notification field
 * 
 * @param responseData - The API response data
 * @returns true if notification exists, false otherwise
 */
export function hasNotification(responseData: ApiResponse | null | undefined): boolean {
  return !!(responseData?.notification);
}

