/**
 * Cache Service - In-memory caching for performance
 */

import { Injectable } from '@nestjs/common';
import NodeCache from 'node-cache';
import { logger } from '../utils/logger.js';

@Injectable()
export class CacheService {
  private cache: NodeCache;
  private stats = {
    hits: 0,
    misses: 0,
  };

  constructor() {
    // TTL in seconds
    this.cache = new NodeCache({
      stdTTL: 60, // Default 60 seconds
      checkperiod: 120, // Check for expired keys every 120 seconds
      useClones: false, // Better performance
    });

    logger.info('Cache service initialized');
  }

  /**
   * Get value from cache
   */
  get(key: string): any {
    const value = this.cache.get(key);
    if (value !== undefined) {
      this.stats.hits++;
      return value;
    }
    this.stats.misses++;
    return null;
  }

  /**
   * Set value in cache
   */
  set(key: string, value: any, ttl: number = 60): boolean {
    return this.cache.set(key, value, ttl);
  }

  /**
   * Delete value from cache
   */
  del(key: string): number {
    return this.cache.del(key);
  }

  /**
   * Clear all cache
   */
  flush(): void {
    this.cache.flushAll();
    logger.info('Cache flushed');
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const total = this.stats.hits + this.stats.misses;
    const hitRate = total > 0 ? (this.stats.hits / total) * 100 : 0;

    return {
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: hitRate.toFixed(2),
      keys: this.cache.keys().length,
    };
  }
}

