/**
 * Simple logger utility
 */

const logLevels = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3,
} as const;

type LogLevel = keyof typeof logLevels;

const currentLogLevel =
  logLevels[(process.env.LOG_LEVEL?.toUpperCase() as LogLevel) || 'INFO'] ??
  logLevels.INFO;

export const logger = {
  error: (...args: any[]) => {
    if (currentLogLevel >= logLevels.ERROR) {
      console.error('❌ [ERROR]', ...args);
    }
  },

  warn: (...args: any[]) => {
    if (currentLogLevel >= logLevels.WARN) {
      console.warn('⚠️  [WARN]', ...args);
    }
  },

  info: (...args: any[]) => {
    if (currentLogLevel >= logLevels.INFO) {
      console.log('ℹ️  [INFO]', ...args);
    }
  },

  debug: (...args: any[]) => {
    if (currentLogLevel >= logLevels.DEBUG) {
      console.log('🔍 [DEBUG]', ...args);
    }
  },
};

