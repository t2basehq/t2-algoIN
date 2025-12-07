/**
 * Cache decorator for setting TTL on endpoints
 */

import { SetMetadata } from '@nestjs/common';

export const CACHE_TTL_KEY = 'cache-ttl';
export const SKIP_CACHE_KEY = 'skip-cache';

export const CacheTTL = (ttl: number) => SetMetadata(CACHE_TTL_KEY, ttl);
export const SkipCache = () => SetMetadata(SKIP_CACHE_KEY, true);
