/**
 * Market API Routes v1
 */

import express from 'express';
import marketService from '../../services/marketService.js';
import { cacheMiddleware } from '../../middleware/cache.js';
import { validationRules, validate } from '../../middleware/validator.js';
import { lenientLimiter } from '../../middleware/security.js';

const router = express.Router();

/**
 * GET /api/v1/market/status
 * Get current market status
 */
router.get(
    '/status',
    lenientLimiter, // Lenient rate limit for frequent checks
    cacheMiddleware(30), // Cache for 30 seconds
    (req, res, next) => {
        try {
            const status = marketService.getMarketStatus();
            res.json({
                success: true,
                data: status,
                timestamp: new Date().toISOString(),
            });
        } catch (error) {
            next(error);
        }
    },
);

/**
 * GET /api/v1/market/time
 * Get current market time
 */
router.get(
    '/time',
    lenientLimiter, // Lenient rate limit for frequent time updates
    validationRules.marketTime,
    validate,
    cacheMiddleware(5), // Cache for 5 seconds (time updates frequently)
    (req, res, next) => {
        try {
            const status = marketService.getMarketStatus();
            const timeUntilChange = marketService.getTimeUntilMarketChange();

            res.json({
                success: true,
                data: {
                    currentTime: status.currentTime,
                    istTime: status.istTime,
                    isMarketOpen: status.isOpen,
                    timeUntilChange,
                },
                timestamp: new Date().toISOString(),
            });
        } catch (error) {
            next(error);
        }
    },
);

export default router;

