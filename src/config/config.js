/**
 * Configuration file for the automation application
 */

export const config = {
    // Server settings
    server: {
        port: process.env.PORT || 3000,
        env: process.env.NODE_ENV || 'development',
        frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    },

    // Market settings
    market: {
        timezone: 'Asia/Kolkata',
        exchange: 'NSE', // National Stock Exchange
        // Market hours (IST)
        marketOpen: '09:15',
        marketClose: '15:30',
    },

    // API settings (to be configured)
    api: {
        // Add your broker API credentials here
        // Example: Zerodha, Upstox, etc.
        version: 'v1',
    },

    // Trading settings
    trading: {
        // Add your trading parameters here
    },

    // Logging
    logging: {
        level: process.env.LOG_LEVEL || 'info',
        enableFileLogging: true,
    },
};

