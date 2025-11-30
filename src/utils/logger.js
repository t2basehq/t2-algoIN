/**
 * Simple logger utility
 */

const logLevels = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3,
};

const currentLogLevel = logLevels[process.env.LOG_LEVEL?.toUpperCase()] ?? logLevels.INFO;

export const logger = {
  error: (...args) => {
    if (currentLogLevel >= logLevels.ERROR) {
      console.error('❌ [ERROR]', ...args);
    }
  },
  
  warn: (...args) => {
    if (currentLogLevel >= logLevels.WARN) {
      console.warn('⚠️  [WARN]', ...args);
    }
  },
  
  info: (...args) => {
    if (currentLogLevel >= logLevels.INFO) {
      console.log('ℹ️  [INFO]', ...args);
    }
  },
  
  debug: (...args) => {
    if (currentLogLevel >= logLevels.DEBUG) {
      console.log('🔍 [DEBUG]', ...args);
    }
  },
};

