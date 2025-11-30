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

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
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

        // Don't log 404 errors for common system requests (Chrome DevTools, favicon, etc.)
        const isSystemRequest =
            status === HttpStatus.NOT_FOUND &&
            (request.url.startsWith('/.well-known') ||
                request.url === '/favicon.ico' ||
                request.url.includes('chrome-devtools'));

        if (!isSystemRequest) {
            logger.error('Error:', exception);
        }

        const errorResponse = {
            error: {
                message:
                    typeof message === 'string'
                        ? message
                        : (message as any).message || message,
                ...(process.env.NODE_ENV === 'development' && {
                    stack:
                        exception instanceof Error
                            ? exception.stack
                            : undefined,
                }),
            },
            timestamp: new Date().toISOString(),
            path: request.url,
        };

        response.status(status).json(errorResponse);
    }
}
