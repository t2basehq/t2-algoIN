/**
 * API Routes - Legacy endpoints (for backward compatibility)
 * New endpoints should use /api/v1/*
 */

import express from 'express';
import v1Routes from './v1/index.js';
import marketService from '../services/marketService.js';
import { cacheMiddleware } from '../middleware/cache.js';
import { lenientLimiter } from '../middleware/security.js';

const router = express.Router();

// API Versioning - Mount v1 routes
router.use('/v1', v1Routes);

// Legacy endpoints (backward compatibility)
// Status endpoint - uses lenient limiter for frequent checks
router.get('/status', lenientLimiter, cacheMiddleware(30), (req, res) => {
    const status = marketService.getMarketStatus();
    res.json({
        status: 'running',
        timestamp: new Date().toISOString(),
        timezone: status.timezone,
        market: {
            exchange: status.exchange,
            open: status.marketOpen,
            close: status.marketClose,
        },
    });
});

// Market time endpoint - uses lenient limiter for frequent updates
router.get('/market-time', lenientLimiter, cacheMiddleware(5), (req, res) => {
    const status = marketService.getMarketStatus();
    res.json({
        currentTime: status.currentTime,
        istTime: status.istTime,
        isMarketOpen: status.isOpen,
        marketHours: {
            open: status.marketOpen,
            close: status.marketClose,
        },
    });
});

// Legacy health check
router.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
    });
});

export default router;

