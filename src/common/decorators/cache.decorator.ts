/**
 * Cache decorator for setting TTL on endpoints
 */

import { SetMetadata } from '@nestjs/common';

export const CACHE_TTL_KEY = 'cache-ttl';
export const CacheTTL = (ttl: number) => SetMetadata(CACHE_TTL_KEY, ttl);
