/**
 * Trade Automation - Indian Stock Market
 * Main entry point for the automation application
 */

import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { config } from './config/config.js';
import { logger } from './utils/logger.js';
import apiRoutes from './routes/api.js';
import {
    corsOptions,
    apiLimiter,
    securityHeaders,
} from './middleware/security.js';
import { compressionMiddleware } from './middleware/compression.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import cors from 'cors';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = config.server.port;
const publicPath = join(__dirname, '../public');

// Trust proxy (important for rate limiting behind reverse proxy)
app.set('trust proxy', 1);

// Security middleware
app.use(securityHeaders);
app.use(cors(corsOptions));

// Compression middleware (gzip responses)
app.use(compressionMiddleware);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static files (frontend) - built by Vite
app.use(
    express.static(publicPath, {
        maxAge: '1d', // Cache static files for 1 day
        etag: true,
        index: false, // Don't serve index.html for directory requests
    }),
);

// API Routes with rate limiting
app.use('/api', apiLimiter, apiRoutes);

// Health check (no rate limit)
app.get('/health', (req, res) => {
    res.json({ status: 'healthy' });
});

// 404 handler for API routes
app.use('/api/*', notFoundHandler);

// Serve frontend for all other routes (SPA fallback)
// Only serve index.html if it exists (after Vite build)
app.get('*', (req, res, next) => {
    // Don't serve HTML for API routes
    if (req.path.startsWith('/api')) {
        return next();
    }

    const indexPath = join(publicPath, 'index.html');
    res.sendFile(indexPath, (err) => {
        if (err) {
            // If index.html doesn't exist, serve a simple message
            // This happens when frontend hasn't been built yet
            if (err.code === 'ENOENT') {
                res.status(200).send(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <title>Trade Automation - Backend Running</title>
                        <style>
                            body { font-family: Arial; text-align: center; padding: 50px; }
                            .status { color: #10b981; font-size: 24px; }
                        </style>
                    </head>
                    <body>
                        <div class="status">✅ Backend API is running</div>
                        <p>Run <code>npm run build:frontend</code> to build the frontend</p>
                        <p>Or run <code>npm run dev</code> to start both frontend and backend</p>
                        <p>API available at: <a href="/api/v1/system/health">/api/v1/system/health</a></p>
                    </body>
                    </html>
                `);
            } else {
                next(err);
            }
        }
    });
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Start server
async function initialize() {
    try {
        app.listen(PORT, () => {
            logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            logger.info('🚀 Trade Automation Application Started');
            logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            logger.info(`✅ Server running on http://localhost:${PORT}`);
            logger.info(`🌍 Environment: ${config.server.env}`);
            logger.info(
                `⏰ Current time: ${new Date().toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                })}`,
            );
            logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        });
    } catch (error) {
        logger.error('Error initializing application:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM signal received: closing HTTP server');
    process.exit(0);
});

process.on('SIGINT', () => {
    logger.info('SIGINT signal received: closing HTTP server');
    process.exit(0);
});

// Start the application
initialize();
