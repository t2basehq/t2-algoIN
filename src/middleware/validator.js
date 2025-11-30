/**
 * Request validation middleware
 */

import { body, param, query, validationResult } from 'express-validator';
import { logger } from '../utils/logger.js';

/**
 * Validation error handler
 */
export const validate = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        logger.warn('Validation errors:', errors.array());
        return res.status(400).json({
            error: {
                message: 'Validation failed',
                details: errors.array(),
            },
            timestamp: new Date().toISOString(),
        });
    }
    next();
};

/**
 * Common validation rules
 */
export const validationRules = {
    // Market time validation
    marketTime: [
        query('timezone')
            .optional()
            .isString()
            .withMessage('Timezone must be a string'),
    ],

    // Pagination validation
    pagination: [
        query('page')
            .optional()
            .isInt({ min: 1 })
            .withMessage('Page must be a positive integer'),
        query('limit')
            .optional()
            .isInt({ min: 1, max: 100 })
            .withMessage('Limit must be between 1 and 100'),
    ],
};

