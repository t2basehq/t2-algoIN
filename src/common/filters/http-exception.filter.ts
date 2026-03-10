/**
 * Global exception filter for error handling
 */

import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { logger } from '../../utils/logger.js';
import { NotificationService } from '../../notifications/notification.service.js';

interface ExceptionMessage {
    notification?: any;
    success?: boolean;
    error?: {
        message?: string;
        stack?: string;
    };
    message?: string;
    timestamp?: string;
    [key: string]: any;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    constructor(private readonly notificationService: NotificationService) {}

    catch(exception: unknown, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        let status = HttpStatus.INTERNAL_SERVER_ERROR;
        let message: string | object = 'Internal Server Error';

        if (exception instanceof HttpException) {
            status = exception.getStatus();
            message = exception.getResponse();
        }

        // If message is an object, preserve its structure (including notification field)
        const messageObj = typeof message === 'object' && message !== null ? message as ExceptionMessage : null;

        // Don't log 404 errors for common system requests (Chrome DevTools, favicon, etc.)
        const isSystemRequest =
            status === HttpStatus.NOT_FOUND &&
            (request.url.startsWith('/.well-known') ||
                request.url === '/favicon.ico' ||
                request.url.includes('chrome-devtools'));

        // Don't log 401 errors for expired tokens (expected behavior, not an error)
        const isExpiredToken =
            status === HttpStatus.UNAUTHORIZED &&
            (typeof message === 'string'
                ? message.includes('expired') || message.includes('token is expired')
                : (messageObj?.error?.message?.includes('expired') ||
                   messageObj?.error?.message?.includes('token is expired') ||
                   messageObj?.message?.includes('expired')));

        if (!isSystemRequest && !isExpiredToken) {
            logger.error('Error:', exception);
            
            if (status >= 500) {
                const errorMsg = exception instanceof Error ? exception.message : (typeof message === 'string' ? message : JSON.stringify(message));
                this.notificationService.notify({
                    type: 'CRITICAL_ERROR',
                    channels: ['TELEGRAM'],
                    data: {
                        error_type: exception?.constructor?.name || 'UnknownError',
                        message: `[${request.method}] ${request.url} - ${errorMsg}`
                    }
                }).catch(() => {});
            }
        } else if (isExpiredToken) {
            // Log expired tokens at debug level only (expected behavior)
            logger.debug(`Token expired for ${request.url}`);
        }
        const notification = messageObj?.notification || null;
        const success = messageObj?.success !== undefined ? messageObj.success : false;

        const errorResponse: any = {
            error: {
                message:
                    typeof message === 'string'
                        ? message
                        : (messageObj?.error?.message || 
                           (messageObj?.message) || 
                           (typeof message === 'object' ? JSON.stringify(message) : message)),
                ...(process.env.NODE_ENV === 'development' && {
                    stack:
                        exception instanceof Error
                            ? exception.stack
                            : undefined,
                }),
                ...(messageObj?.error?.stack && {
                    stack: messageObj.error.stack,
                }),
            },
            ...(success !== undefined && { success }),
            ...(messageObj?.timestamp && { timestamp: messageObj.timestamp }),
            ...(!messageObj?.timestamp && { timestamp: new Date().toISOString() }),
            path: request.url,
        };

        // Preserve notification field if it exists in the exception response
        if (notification) {
            errorResponse.notification = notification;
        }

        response.status(status).json(errorResponse);
    }
}
