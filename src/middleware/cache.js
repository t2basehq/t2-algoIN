/**
 * Cache middleware for API responses
 */

import cacheService from '../services/cacheService.js';
import { logger } from '../utils/logger.js';

/**
 * Cache middleware - caches GET requests
 */
export const cacheMiddleware = (ttl = 60) => {
    return (req, res, next) => {
        // Only cache GET requests
        if (req.method !== 'GET') {
            return next();
        }

        const key = `cache:${req.originalUrl}`;
        const cached = cacheService.get(key);

        if (cached) {
            logger.debug(`Cache hit: ${key}`);
            return res.json(cached);
        }

        // Store original json method
        const originalJson = res.json.bind(res);

        // Override json method to cache response
        res.json = function (data) {
            cacheService.set(key, data, ttl);
            logger.debug(`Cache set: ${key} (TTL: ${ttl}s)`);
            return originalJson(data);
        };

        next();
    };
};

/**
 * Clear cache for specific pattern
 */
export const clearCache = (pattern) => {
    const keys = cacheService.cache.keys();
    const regex = new RegExp(pattern);
    let cleared = 0;

    keys.forEach((key) => {
        if (regex.test(key)) {
            cacheService.del(key);
            cleared++;
        }
    });

    logger.info(`Cleared ${cleared} cache entries matching: ${pattern}`);
    return cleared;
};

