/**
 * Cache interceptor for API responses
 */

import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
} from '@nestjs/common';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Reflector } from '@nestjs/core';
import { CacheService } from '../../services/cache.service.js';
import { logger } from '../../utils/logger.js';
import { CACHE_TTL_KEY, SKIP_CACHE_KEY } from '../decorators/cache.decorator.js';

@Injectable()
export class CacheInterceptor implements NestInterceptor {
    constructor(
        private cacheService: CacheService,
        private reflector: Reflector,
    ) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest();

        // Check if cache should be skipped for this endpoint
        const skipCache = this.reflector.get<boolean>(
            SKIP_CACHE_KEY,
            context.getHandler(),
        );
        if (skipCache) {
            logger.debug(`Cache skipped for: ${request.originalUrl}`);
            return next.handle();
        }

        // Only cache GET requests
        if (request.method !== 'GET') {
            return next.handle();
        }

        // Get TTL from metadata or use default
        const ttl =
            this.reflector.get<number>(CACHE_TTL_KEY, context.getHandler()) ||
            60;
        const key = `cache:${request.originalUrl}`;

        // Check cache
        const cached = this.cacheService.get(key);
        if (cached) {
            logger.debug(`Cache hit: ${key}`);
            return of(cached);
        }

        // Cache miss - proceed and cache response
        return next.handle().pipe(
            tap((data) => {
                this.cacheService.set(key, data, ttl);
                logger.debug(`Cache set: ${key} (TTL: ${ttl}s)`);
            }),
        );
    }
}
