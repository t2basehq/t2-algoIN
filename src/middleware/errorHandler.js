/**
 * Error handling middleware
 */

import { logger } from '../utils/logger.js';

export const errorHandler = (err, req, res, next) => {
    logger.error('Error:', err);

    const statusCode = err.statusCode || 500;
    const message = err.message || 'Internal Server Error';

    // Don't leak error details in production
    const errorResponse = {
        error: {
            message,
            ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
        },
        timestamp: new Date().toISOString(),
    };

    res.status(statusCode).json(errorResponse);
};

export const notFoundHandler = (req, res, next) => {
    res.status(404).json({
        error: {
            message: `Route ${req.originalUrl} not found`,
        },
        timestamp: new Date().toISOString(),
    });
};

