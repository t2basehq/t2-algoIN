/**
 * API Constants
 */

export const API_ENDPOINTS = {
  // Legacy endpoints (used by frontend)
  LEGACY_STATUS: '/api/status',
  LEGACY_MARKET_TIME: '/api/market-time',
  LEGACY_HEALTH: '/api/health',
  
  // Versioned endpoints
  V1_MARKET_STATUS: '/api/v1/market/status',
  V1_MARKET_TIME: '/api/v1/market/time',
  V1_SYSTEM_HEALTH: '/api/v1/system/health',
  V1_SYSTEM_STATS: '/api/v1/system/stats',
  V1_PORTFOLIO_POSITIONS: '/api/v1/portfolio/positions',
  
  // Legacy portfolio endpoint
  LEGACY_PORTFOLIO: '/api/portfolio',
  
  // Health check
  HEALTH: '/health',
} as const;

export const CACHE_TTL = {
  MARKET_STATUS: 30, // 30 seconds
  MARKET_TIME: 5, // 5 seconds
  SYSTEM_STATS: 0, // No cache
} as const;

export const RATE_LIMITS = {
  DEFAULT: { limit: 120, ttl: 60000 }, // 120 requests per minute
  LENIENT: { limit: 180, ttl: 60000 }, // 180 requests per minute (for frequent checks)
  STRICT: { limit: 10, ttl: 60000 }, // 10 requests per minute
} as const;

