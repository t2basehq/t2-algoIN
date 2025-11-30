/**
 * Security middleware
 */

import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

// CORS configuration
export const corsOptions = {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
    optionsSuccessStatus: 200,
};

// Rate limiting - More lenient for dashboard use
export const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 120, // Allow 120 requests per minute (2 per second) - enough for dashboard updates
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
    // Skip rate limiting for localhost in development
    skip: (req) => {
        const isLocalhost = req.ip === '127.0.0.1' || 
                          req.ip === '::1' || 
                          req.ip === '::ffff:127.0.0.1' ||
                          req.headers.host?.includes('localhost');
        return process.env.NODE_ENV === 'development' && isLocalhost;
    },
});

// Lenient rate limiter for time-sensitive endpoints (market time, status)
export const lenientLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 180, // Allow 180 requests per minute (3 per second) for frequent updates
    message: 'Too many requests, please slow down.',
    standardHeaders: true,
    legacyHeaders: false,
    // Skip rate limiting for localhost in development
    skip: (req) => {
        const isLocalhost = req.ip === '127.0.0.1' || 
                          req.ip === '::1' || 
                          req.ip === '::ffff:127.0.0.1' ||
                          req.headers.host?.includes('localhost');
        return process.env.NODE_ENV === 'development' && isLocalhost;
    },
});

// Strict rate limiter for write operations (if needed in future)
export const strictLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 20, // Limit write operations to 20 per minute
    message: 'Too many requests, please slow down.',
});

// Security headers
export const securityHeaders = helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'https:'],
        },
    },
    crossOriginEmbedderPolicy: false,
});

