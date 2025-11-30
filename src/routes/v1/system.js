/**
 * System API Routes v1
 */

import express from 'express';
import cacheService from '../../services/cacheService.js';

const router = express.Router();

/**
 * GET /api/v1/system/health
 * Health check endpoint
 */
router.get('/health', (req, res) => {
    res.json({
        success: true,
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
    });
});

/**
 * GET /api/v1/system/stats
 * Get system statistics
 */
router.get('/stats', (req, res) => {
    const cacheStats = cacheService.getStats();

    res.json({
        success: true,
        data: {
            cache: cacheStats,
            process: {
                uptime: process.uptime(),
                memory: process.memoryUsage(),
                cpu: process.cpuUsage(),
            },
        },
        timestamp: new Date().toISOString(),
    });
});

export default router;

