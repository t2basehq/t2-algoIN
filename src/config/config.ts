/**
 * Configuration file for the automation application
 */

// Helper function to get env var (reads at runtime, not module load time)
const getEnv = (key: string, defaultValue: string = ''): string => {
    return process.env[key] || defaultValue;
};

export const config = {
    // Server settings
    server: {
        get port() {
            return Number(getEnv('PORT')) || 3000;
        },
        get env() {
            return getEnv('NODE_ENV', 'development');
        },
        get frontendUrl() {
            return getEnv('FRONTEND_URL', 'http://localhost:3000');
        },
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

    // DhanHQ API configuration - uses getters to read at runtime
    // NOTE: accessToken and clientId are now retrieved from user profiles, not environment variables
    dhan: {
        get baseUrl() {
            return getEnv('DHANHQ_API_BASE_URL') || 'https://api.dhan.co';
        },
        // DEPRECATED: Access tokens are now retrieved from user profiles
        // Kept for backward compatibility but will return empty string
        get accessToken() {
            // Return empty - tokens are now user-specific from profile table
            return '';
        },
        // DEPRECATED: Client IDs are now retrieved from user profiles
        // Kept for backward compatibility but will return empty string
        get clientId() {
            // Return empty - client IDs are now user-specific from profile table
            return '';
        },
        websocket: {
            get url() {
                return (
                    getEnv('DHANHQ_WEBSOCKET_URL') || 'wss://api-feed.dhan.co'
                );
            },
            get version() {
                return getEnv('DHANHQ_WEBSOCKET_VERSION') || '2';
            },
            get authType() {
                // DhanHQ expects authType as number 2, not string
                const authType = getEnv('DHANHQ_WEBSOCKET_AUTH_TYPE');
                return authType ? String(authType) : '2';
            },
            // DEPRECATED: Access tokens are now retrieved from user profiles
            get accessToken() {
                // Return empty - tokens are now user-specific from profile table
                return '';
            },
            // DEPRECATED: Client IDs are now retrieved from user profiles
            get clientId() {
                // Return empty - client IDs are now user-specific from profile table
                return '';
            },
        },
    },

    // Trading settings
    trading: {
        // Add your trading parameters here
    },

    // Logging
    logging: {
        get level() {
            return getEnv('LOG_LEVEL', 'info');
        },
        enableFileLogging: true,
    },

    // Supabase configuration
    supabase: {
        get url() {
            // Try SUPABASE_URL first, then fallback to NEXT_PUBLIC_SUPABASE_URL
            // This allows using either backend or frontend env var names
            return (
                getEnv('SUPABASE_URL') ||
                getEnv('NEXT_PUBLIC_SUPABASE_URL') ||
                ''
            );
        },
        get anonKey() {
            // Try SUPABASE_ANON_KEY first, then fallback to NEXT_PUBLIC_SUPABASE_ANON_KEY
            return (
                getEnv('SUPABASE_ANON_KEY') ||
                getEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') ||
                ''
            );
        },
        get serviceRoleKey() {
            return getEnv('SUPABASE_SERVICE_ROLE_KEY');
        },
    },
};
