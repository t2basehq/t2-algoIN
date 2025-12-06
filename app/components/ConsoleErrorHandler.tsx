'use client';

import { useEffect } from 'react';

/**
 * Helper function to dispatch error notification to NotificationBar
 */
function dispatchErrorNotification(
    errorMessage: string,
    errorTitle: string = 'Error',
    source: string = 'console-error',
) {
    if (typeof window === 'undefined') {
        return;
    }

    // Limit message length to avoid overwhelming the UI
    const maxLength = 200;
    const truncatedMessage =
        errorMessage.length > maxLength
            ? errorMessage.substring(0, maxLength) + '...'
            : errorMessage;

    const notificationId = `${source}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const notification = {
        id: notificationId,
        message: truncatedMessage,
        type: 'error' as const,
        title: errorTitle,
        timestamp: new Date().toISOString(),
        created_at: new Date().toISOString(),
        hasDelay: true, // Auto-hide after delay
    };

    const event = new CustomEvent('api-notification', {
        detail: {
            notification: notification,
            source: source,
            timestamp: new Date().toISOString(),
        },
    });

    window.dispatchEvent(event);
}

/**
 * Helper function to extract error message from various formats
 */
function extractErrorMessage(args: any[]): { message: string; title: string } {
    let errorMessage = '';
    let errorTitle = 'Error';

    // Try to extract meaningful error message
    for (const arg of args) {
        if (typeof arg === 'string') {
            errorMessage = arg;
            break;
        } else if (arg instanceof Error) {
            errorMessage = arg.message || arg.toString();
            errorTitle = arg.name || 'Error';
            break;
        } else if (typeof arg === 'object' && arg !== null) {
            // Try to extract message from object
            if (arg.message) {
                errorMessage = String(arg.message);
                if (arg.name) {
                    errorTitle = String(arg.name);
                }
                break;
            } else if (arg.error) {
                errorMessage = String(arg.error);
                break;
            } else if (arg.toString && typeof arg.toString === 'function') {
                const stringified = arg.toString();
                if (stringified !== '[object Object]') {
                    errorMessage = stringified;
                    break;
                }
            }
        }
    }

    // If we still don't have a message, create one from all args
    if (!errorMessage || errorMessage.trim() === '') {
        try {
            errorMessage = args
                .map((arg) => {
                    if (typeof arg === 'object' && arg !== null) {
                        try {
                            return JSON.stringify(arg);
                        } catch {
                            return String(arg);
                        }
                    }
                    return String(arg);
                })
                .join(' ');
        } catch {
            errorMessage = 'An error occurred';
        }
    }

    return { message: errorMessage, title: errorTitle };
}

/**
 * ConsoleErrorHandler Component
 * Intercepts console.error calls, unhandled errors, and promise rejections
 * and displays them in the NotificationBar
 */
export default function ConsoleErrorHandler() {
    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        // Store original console.error
        const originalConsoleError = console.error;

        // Override console.error
        console.error = (...args: any[]) => {
            // Call original console.error first
            originalConsoleError.apply(console, args);

            // Extract error message and title
            const { message, title } = extractErrorMessage(args);

            // Dispatch notification
            dispatchErrorNotification(message, title, 'console-error');
        };

        // Handle unhandled JavaScript errors
        const handleError = (event: ErrorEvent) => {
            const errorMessage =
                event.message ||
                event.error?.message ||
                event.error?.toString() ||
                'An unhandled error occurred';
            const errorTitle = event.error?.name || 'Unhandled Error';

            dispatchErrorNotification(errorMessage, errorTitle, 'unhandled-error');
        };

        // Handle unhandled promise rejections
        const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
            const errorMessage =
                event.reason?.message ||
                event.reason?.toString() ||
                String(event.reason) ||
                'An unhandled promise rejection occurred';
            const errorTitle = 'Unhandled Promise Rejection';

            dispatchErrorNotification(
                errorMessage,
                errorTitle,
                'unhandled-rejection',
            );
        };

        // Add event listeners
        window.addEventListener('error', handleError);
        window.addEventListener('unhandledrejection', handleUnhandledRejection);

        // Cleanup: restore original console.error and remove event listeners
        return () => {
            console.error = originalConsoleError;
            window.removeEventListener('error', handleError);
            window.removeEventListener(
                'unhandledrejection',
                handleUnhandledRejection,
            );
        };
    }, []);

    // This component doesn't render anything
    return null;
}

