/**
 * Trade Automation - Indian Stock Market
 * Main entry point for the automation application (NestJS)
 */

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module.js';
import { config } from './config/config.js';
import { logger } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Trust proxy (important for rate limiting behind reverse proxy)
  app.set('trust proxy', 1);

  // Security middleware
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // CORS configuration
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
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
    .setDescription('API documentation for Trade Automation - Indian Stock Market Application')
    .setVersion('1.0')
    .addTag('Market', 'Market status and time endpoints')
    .addTag('System', 'System health and statistics endpoints')
    .addTag('Legacy', 'Legacy API endpoints for backward compatibility')
    .addTag('Health', 'Health check endpoints')
    .addServer(`http://localhost:${config.server.port}`, 'Development server')
    .addServer(`https://api.example.com`, 'Production server')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, document, {
    customSiteTitle: 'Trade Automation API Docs',
    customfavIcon: '/favicon.ico',
    customCss: '.swagger-ui .topbar { display: none }',
  });

  logger.info(`📚 Swagger documentation available at http://localhost:${config.server.port}/api-docs`);

  // Serve static files (frontend) - built by Vite
  const publicPath = join(__dirname, '../public');
  app.useStaticAssets(publicPath, {
    maxAge: '1d', // Cache static files for 1 day
    etag: true,
    index: false, // Don't serve index.html for directory requests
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

