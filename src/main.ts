/**
 * Trade Automation - Indian Stock Market
 * Main entry point for the automation application (NestJS)
 */

// Load environment variables first
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { existsSync } from 'node:fs';

// Get the project root directorys
// When running from dist: dist/src/main.js -> go up 2 levels to project root
// When running from src: src/main.ts -> go up 1 level to project root
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Try multiple possible paths
const possiblePaths = [
    resolve(__dirname, '../../.env'), // dist/src -> project root
    resolve(__dirname, '../.env'), // dist -> project root or src -> project root
    resolve(__dirname, '.env'), // current directory
    resolve(process.cwd(), '.env'), // current working directory
];

let envPath = null;
for (const path of possiblePaths) {
    if (existsSync(path)) {
        envPath = path;
        break;
    }
}

// If no .env found, try process.cwd() as fallback
if (!envPath) {
    envPath = resolve(process.cwd(), '.env');
}

const result = dotenv.config({ path: envPath });
if (result.error) {
    console.warn('Warning: Could not load .env file:', result.error.message);
} else {
    console.log(`✅ Loaded .env from: ${envPath}`);
    // Note: DHANHQ_ACCESS_TOKEN is no longer used - tokens are now user-specific from profile table
}

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { join } from 'path';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module.js';
import { config } from './config/config.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
    const app = await NestFactory.create<NestExpressApplication>(AppModule);

    // Trust proxy (important for rate limiting behind reverse proxy)
    app.set('trust proxy', 1);

    // Get Supabase URL for CSP (allow both frontend and backend env var names)
    const supabaseUrl =
        process.env.SUPABASE_URL ||
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        '';
    
    // Extract domain from Supabase URL if available
    let supabaseDomain = '';
    if (supabaseUrl) {
        try {
            const url = new URL(supabaseUrl);
            supabaseDomain = url.origin;
        } catch (e) {
            // If URL parsing fails, use the full URL
            supabaseDomain = supabaseUrl;
        }
    }

    // Build connectSrc array - allow Supabase and self
    const connectSrc = ["'self'"];
    if (supabaseDomain) {
        connectSrc.push(supabaseDomain);
    } else {
        // Fallback: allow all HTTPS connections if Supabase URL not configured
        // This is safer than blocking everything
        connectSrc.push('https:');
    }

    // Security middleware
    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'self'"],
                    connectSrc: connectSrc, // Allow connections to Supabase
                    styleSrc: ["'self'", "'unsafe-inline'"],
                    scriptSrc: ["'self'", "'unsafe-inline'"],
                    imgSrc: ["'self'", 'data:', 'https:'],
                    fontSrc: ["'self'", 'data:', 'https:'],
                },
            },
            crossOriginEmbedderPolicy: false,
        }),
    );

    // CORS configuration
    app.enableCors({
        origin: [
            process.env.FRONTEND_URL || 'http://localhost:3000',
            'http://localhost:3001', // Next.js dev server
            'http://localhost:5173', // Vite dev server (legacy)
        ],
        credentials: true,
        optionsSuccessStatus: 200,
    });

    // Compression middleware
    app.use(
        compression({
            filter: (req, res) => {
                // Don't compress responses if this request header is present
                if (req.headers['x-no-compression']) {
                    return false;
                }
                return compression.filter(req, res);
            },
            level: 6, // Compression level (1-9)
        }),
    );

    // Global validation pipe
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
        }),
    );

    // Swagger API Documentation
    const swaggerConfig = new DocumentBuilder()
        .setTitle('Trade Automation API')
        .setDescription(
            'API documentation for Trade Automation - Indian Stock Market Application',
        )
        .setVersion('1.0')
        .addTag('Market', 'Market status and time endpoints')
        .addTag('System', 'System health and statistics endpoints')
        .addTag('Database', 'Database and Supabase endpoints')
        .addTag('Legacy', 'Legacy API endpoints for backward compatibility')
        .addTag('Health', 'Health check endpoints')
        .addServer(
            `http://localhost:${config.server.port}`,
            'Development server',
        )
        .addServer(`https://api.example.com`, 'Production server')
        .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api-docs', app, document, {
        customSiteTitle: 'Trade Automation API Docs',
        customfavIcon: '/favicon.ico',
        customCss: '.swagger-ui .topbar { display: none }',
    });

    logger.info(
        `📚 Swagger documentation available at http://localhost:${config.server.port}/api-docs`,
    );

    // Handle system requests silently (before static assets)
    app.use((req, res, next) => {
        // Silently return 204 (No Content) for common browser/system requests
        // This prevents 404 errors in console for requests browsers make automatically
        const systemRequests = [
            '/favicon.ico',
            '/apple-touch-icon.png',
            '/apple-touch-icon-precomposed.png',
            '/robots.txt',
            '/sitemap.xml',
        ];
        
        if (
            req.url.startsWith('/.well-known') ||
            systemRequests.includes(req.url)
        ) {
            return res.status(204).end(); // 204 No Content - silent success
        }
        next();
    });

    // Serve static files (frontend) - built by Next.js
    const nextJsPath = join(__dirname, '../out');
    app.useStaticAssets(nextJsPath, {
        maxAge: '1d', // Cache static files for 1 day
        etag: true,
        index: false, // Don't serve index.html for directory requests
        prefix: '/', // Serve from root
    });

    // SPA fallback - serve index.html for non-API routes (must be after all API routes)
    app.use((req, res, next) => {
        // Skip API routes, Swagger docs, static assets, and system requests
        if (
            req.url.startsWith('/api') ||
            req.url.startsWith('/api-docs') ||
            req.url.startsWith('/_next') ||
            req.url.startsWith('/.well-known') || // Chrome DevTools, Apple App Site Association, etc.
            req.url.startsWith('/favicon.ico') ||
            req.url.includes('.') // Files with extensions
        ) {
            return next();
        }

        // Serve index.html for SPA routing
        const indexPath = join(nextJsPath, 'index.html');
        res.sendFile(indexPath, (err) => {
            if (err) {
                // If index.html doesn't exist, serve a simple message
                if ((err as any).code === 'ENOENT') {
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
                <p>Swagger docs: <a href="/api-docs">/api-docs</a></p>
            </body>
            </html>
          `);
                } else {
                    next(err);
                }
            }
        });
    });

    const PORT = config.server.port;
    await app.listen(PORT);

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

    // Log configuration status
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    logger.info('📋 Configuration Status:');

    // Debug: Check environment variables directly
    logger.info(
        `   Env DHANHQ_ACCESS_TOKEN: ⚠️  Deprecated (tokens now from user profiles)`,
    );
    logger.info(
        `   Config accessToken: ⚠️  Deprecated (tokens now from user profiles)`,
    );

    logger.info(
        `   DhanHQ API: ✅ Using user-specific tokens from profile table`,
    );
    logger.info(`   DhanHQ Base URL: ${config.dhan.baseUrl}`);
    logger.info(
        `   Supabase: ${config.supabase.url ? '✅ Configured' : '⚠️  Not configured (optional)'}`,
    );
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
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
bootstrap().catch((error) => {
    logger.error('Error initializing application:', error);
    process.exit(1);
});
