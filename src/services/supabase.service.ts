/**
 * Supabase Service - Database operations
 */

import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config/config.js';
import {
    MarketStatusHistory,
    TradingLog,
    SystemEvent,
    UserSettings,
    Profile,
    Notification,
    SymbolData,
    OptionContract,
    Candle,
    TradingSession,
    Zone,
} from '../common/types/database.types.js';
import { encrypt, decrypt } from '../common/utils/encryption.util.js';

@Injectable()
export class SupabaseService implements OnModuleInit {
    private readonly logger = new Logger(SupabaseService.name);
    private client: SupabaseClient;
    private serviceRoleClient: SupabaseClient | null = null;
    private isConnected = false;

    constructor() {
        const supabaseConfig = config.supabase;
        const url = supabaseConfig.url?.trim() || '';
        const anonKey = supabaseConfig.anonKey?.trim() || '';

        if (!url || !anonKey) {
            this.logger.warn(
                'Supabase credentials not configured. Database features will be disabled.',
            );
            this.logger.warn(
                `URL: ${url ? 'SET' : 'NOT SET'}, ANON_KEY: ${anonKey ? 'SET' : 'NOT SET'}`,
            );
            return;
        }

        // Validate URL format
        if (!url.startsWith('https://') || !url.includes('.supabase.co')) {
            this.logger.error(
                `Invalid Supabase URL format: ${url}. Expected: https://xxxxx.supabase.co`,
            );
            return;
        }

        // Normalize URL (remove trailing slashes)
        const normalizedUrl = url.replace(/\/+$/, '');

        try {
            this.client = createClient(normalizedUrl, anonKey, {
                auth: {
                    persistSession: false,
                },
            });

            // Create service role client for backend operations that need to bypass RLS
            if (supabaseConfig.serviceRoleKey) {
                this.serviceRoleClient = createClient(
                    normalizedUrl,
                    supabaseConfig.serviceRoleKey,
                    {
                        auth: {
                            persistSession: false,
                            autoRefreshToken: false,
                        },
                    },
                );
                this.logger.log('Supabase service role client initialized');
            } else {
                this.logger.warn(
                    'Supabase service role key not configured. Some backend operations may fail.',
                );
            }

            this.logger.log(
                `Supabase client initialized with URL: ${normalizedUrl.substring(0, 30)}...`,
            );
        } catch (error) {
            this.logger.error('Failed to initialize Supabase client', error);
        }
    }

    async onModuleInit() {
        if (this.client) {
            await this.testConnection();
        }
    }

    async unsubscribeFromRealtimeLogs(userId: string) {
        if (!this.client) return;

        const channel = this.client.channel(`db-changes-${userId}`);
        if (channel) {
            await this.client.removeChannel(channel);
        }
    }

    /**
     * Get Symbol ID by Name
     */
    async getSymbolByName(symbolName: string): Promise<SymbolData | null> {
        if (!this.isDatabaseConnected()) return null;

        try {
            const { data, error } = await this.client
                .from('symbols')
                .select('*')
                .eq('symbol_name', symbolName)
                .single();

            if (error) {
                if (error.code !== 'PGRST116') {
                    this.logger.error(`Error fetching symbol by name: ${symbolName}`, error.message);
                }
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error(`Exception finding symbol by name: ${symbolName}`, error);
            return null;
        }
    }

    /**
     * Bulk Upsert Option Contracts
     * Ensures duplicates are not added by checking `security_id`
     */
    async saveOptionContracts(contracts: OptionContract[]): Promise<boolean> {
        if (!this.isDatabaseConnected() || contracts.length === 0) return false;

        try {
            const chunkSize = 500;
            for (let i = 0; i < contracts.length; i += chunkSize) {
                const chunk = contracts.slice(i, i + chunkSize);

                // Get all security IDs in this chunk to prevent duplicates
                const securityIds = chunk
                    .map(c => c.security_id)
                    .filter(id => id !== undefined && id !== null);

                let filteredChunk = chunk;

                if (securityIds.length > 0) {
                    // Fetch existing ones from the database
                    const { data: existingRecords } = await this.client
                        .from('option_contracts')
                        .select('security_id')
                        .in('security_id', securityIds);

                    const existingSet = new Set(existingRecords?.map(r => r.security_id) || []);

                    // Filter out contracts that already exist in the database
                    filteredChunk = chunk.filter(
                        c => !c.security_id || !existingSet.has(c.security_id)
                    );
                }

                if (filteredChunk.length === 0) {
                    continue; // Skip the insertion if everything in this chunk already exists
                }

                const { error } = await this.client
                    .from('option_contracts')
                    .insert(filteredChunk);

                if (error) {
                    this.logger.error(`Error saving option contracts: ${error.message}`, error);
                    return false;
                }
            }

            return true;
        } catch (error) {
            this.logger.error('Exception saving option contracts: ', error);
            return false;
        }
    }
    /**
     * Test database connection
     * First tests the URL directly, then tests with Supabase client
     */
    private async testConnection() {
        const supabaseUrl = config.supabase.url?.trim() || '';
        const anonKey = config.supabase.anonKey?.trim() || '';

        if (!supabaseUrl || !anonKey) {
            this.logger.warn(
                'Cannot test connection: URL or key not configured',
            );
            this.isConnected = false;
            return;
        }

        // Step 1: Test URL directly with HTTP request
        try {
            const testUrl = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/`;
            this.logger.debug(`Testing Supabase URL: ${testUrl}`);

            // Create abort controller for timeout
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

            const response = await fetch(testUrl, {
                method: 'GET',
                headers: {
                    apikey: anonKey,
                    Authorization: `Bearer ${anonKey}`,
                    'Content-Type': 'application/json',
                },
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            const responseText = await response.text();

            // Check if we got HTML (Cloudflare error page)
            if (
                responseText.includes('<html>') ||
                responseText.includes('500 Internal Server Error')
            ) {
                this.logger.error(
                    'Supabase URL test failed: Received HTML response (Cloudflare error)',
                );
                this.logger.error(`URL: ${supabaseUrl}`);
                this.logger.error('This usually means:');
                this.logger.error('1. SUPABASE_URL is incorrect');
                this.logger.error('2. Supabase project is paused or deleted');
                this.logger.error('3. Network connectivity issue');
                this.logger.error(
                    '4. The URL might be pointing to wrong endpoint',
                );
                this.isConnected = false;
                return;
            }

            // If we get a response (even if it's an error JSON), the URL is correct
            if (
                response.status === 200 ||
                response.status === 401 ||
                response.status === 404
            ) {
                this.logger.debug('Supabase URL is reachable');
            } else {
                this.logger.warn(
                    `Supabase URL returned status ${response.status}, but URL is reachable`,
                );
            }
        } catch (fetchError: any) {
            const errorMessage = fetchError.message || String(fetchError);
            const errorName = fetchError.name || '';

            // Check for timeout/abort
            if (
                errorName === 'AbortError' ||
                errorMessage.includes('timeout') ||
                errorMessage.includes('aborted')
            ) {
                this.logger.error(
                    'Supabase URL test failed: Connection timeout',
                );
                this.logger.error(`URL: ${supabaseUrl}`);
                this.logger.error(
                    'This usually means the URL is unreachable or network is slow',
                );
                this.isConnected = false;
                return;
            }

            // Check for network errors
            if (
                errorMessage.includes('ECONNREFUSED') ||
                errorMessage.includes('ENOTFOUND')
            ) {
                this.logger.error('Supabase URL test failed: Network error');
                this.logger.error(`URL: ${supabaseUrl}`);
                this.logger.error('This usually means:');
                this.logger.error('1. URL is incorrect or domain not found');
                this.logger.error('2. Network connectivity issue');
                this.isConnected = false;
                return;
            }

            this.logger.warn(`Supabase URL test warning: ${errorMessage}`);
        }

        // Step 2: Test with Supabase client (if URL test passed)
        try {
            // Try a simple query to test connection
            // We'll try profiles table first, then fallback to system_events
            const { error: profilesError } = await this.client
                .from('profiles')
                .select('count')
                .limit(1);

            if (profilesError) {
                const errorMessage =
                    profilesError.message || String(profilesError);

                // Check for HTML response (Cloudflare error, wrong URL, etc.)
                if (
                    errorMessage.includes('<html>') ||
                    errorMessage.includes('500 Internal Server Error')
                ) {
                    this.logger.error(
                        'Supabase client test failed: Received HTML response',
                    );
                    this.logger.error(`URL: ${supabaseUrl}`);
                    this.isConnected = false;
                    return;
                }

                // PGRST116/P42P01 means table doesn't exist, which is okay for first setup
                if (
                    profilesError.code !== 'PGRST116' &&
                    profilesError.code !== '42P01'
                ) {
                    // Try system_events as fallback
                    const { error: eventsError } = await this.client
                        .from('system_events')
                        .select('count')
                        .limit(1);
                    if (eventsError) {
                        const eventsErrorMessage =
                            eventsError.message || String(eventsError);

                        // Check for HTML response in fallback too
                        if (
                            eventsErrorMessage.includes('<html>') ||
                            eventsErrorMessage.includes(
                                '500 Internal Server Error',
                            )
                        ) {
                            this.logger.error(
                                'Supabase client test failed: Received HTML response',
                            );
                            this.logger.error(`URL: ${supabaseUrl}`);
                            this.isConnected = false;
                            return;
                        }

                        if (
                            eventsError.code !== 'PGRST116' &&
                            eventsError.code !== '42P01'
                        ) {
                            this.logger.warn(
                                'Supabase client test failed:',
                                eventsErrorMessage,
                            );
                            // Still mark as connected - URL is reachable, might be RLS or other issue
                            this.isConnected = true;
                            this.logger.log(
                                'Supabase URL is reachable, but query failed (may be RLS or table issue)',
                            );
                            return;
                        }
                    }
                }
            }

            // If we get here, connection is working (even if tables don't exist yet)
            this.isConnected = true;
            this.logger.log('Supabase connection established');
        } catch (error) {
            const errorMessage =
                error instanceof Error ? error.message : String(error);

            // Check for HTML response in catch block too
            if (
                errorMessage.includes('<html>') ||
                errorMessage.includes('500 Internal Server Error')
            ) {
                this.logger.error(
                    'Supabase client test error: Received HTML response',
                );
                this.logger.error(`URL: ${supabaseUrl}`);
                this.isConnected = false;
                return;
            }

            this.logger.warn('Supabase client test error:', errorMessage);
            // Still mark as connected if URL test passed - let actual queries fail if there's a real issue
            if (this.client) {
                this.isConnected = true;
                this.logger.log(
                    'Supabase client available (connection test had warning)',
                );
            }
        }
    }

    /**
     * Get Supabase client instance
     */
    getClient(): SupabaseClient | null {
        return this.client || null;
    }

    /**
     * Get service role client instance for administrative operations (bypasses RLS)
     * IMPORTANT:
     * adminClient uses SUPABASE_SERVICE_ROLE_KEY
     * Only for cron/system-level writes
     * Never use in user-authenticated flows
     */
    getAdminClient(): SupabaseClient | null {
        return this.serviceRoleClient || this.client || null;
    }

    /**
     * @deprecated Use `getAdminClient()` instead
     */
    getServiceRoleClient(): SupabaseClient | null {
        return this.getAdminClient();
    }

    /**
     * Check if database is connected
     */
    isDatabaseConnected(): boolean {
        // If client exists, we consider it connected
        // The actual queries will fail if there's a real connection issue
        return !!this.client;
    }

    /**
     * Log market status to database
     */
    async logMarketStatus(
        status: Omit<MarketStatusHistory, 'id' | 'created_at'>,
    ) {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            const { data, error } = await this.client
                .from('market_status_history')
                .insert([status])
                .select()
                .single();

            if (error) {
                this.logger.error(
                    'Failed to log market status:',
                    (error as any).message || String(error),
                );
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error(
                'Error logging market status:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Get market status history
     */
    async getMarketStatusHistory(limit = 100) {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        try {
            const { data, error } = await this.client
                .from('market_status_history')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(limit);

            if (error) {
                this.logger.error(
                    'Failed to get market status history:',
                    (error as any).message || String(error),
                );
                return [];
            }

            return data || [];
        } catch (error) {
            this.logger.error(
                'Error getting market status history:',
                error instanceof Error ? error.message : String(error),
            );
            return [];
        }
    }

    /**
     * Log trading activity
     */
    async logTradingActivity(log: Omit<TradingLog, 'id' | 'created_at'>) {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            const { data, error } = await this.client
                .from('trading_logs')
                .insert([log])
                .select()
                .single();

            if (error) {
                this.logger.error(
                    'Failed to log trading activity:',
                    (error as any).message || String(error),
                );
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error(
                'Error logging trading activity:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Get trading logs
     */
    async getTradingLogs(limit = 100) {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        try {
            const { data, error } = await this.client
                .from('trading_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(limit);

            if (error) {
                this.logger.error(
                    'Failed to get trading logs:',
                    (error as any).message || String(error),
                );
                return [];
            }

            return data || [];
        } catch (error) {
            this.logger.error(
                'Error getting trading logs:',
                error instanceof Error ? error.message : String(error),
            );
            return [];
        }
    }

    /**
     * Log system event
     */
    async logSystemEvent(event: Omit<SystemEvent, 'id' | 'created_at'>) {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            const client = this.getAdminClient();
            if (!client) return null;

            const { data, error } = await client
                .from('system_events')
                .insert([event])
                .select()
                .single();

            if (error) {
                this.logger.error(
                    'Failed to log system event:',
                    (error as any).message || String(error),
                );
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error(
                'Error logging system event:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Get system events
     */
    async getSystemEvents(limit = 100, eventType?: string) {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        try {
            let query = this.client
                .from('system_events')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(limit);

            if (eventType) {
                query = query.eq('event_type', eventType);
            }

            const { data, error } = await query;

            if (error) {
                this.logger.error(
                    'Failed to get system events:',
                    (error as any).message || String(error),
                );
                return [];
            }

            return data || [];
        } catch (error) {
            this.logger.error(
                'Error getting system events:',
                error instanceof Error ? error.message : String(error),
            );
            return [];
        }
    }

    /**
     * Get user setting
     */
    async getUserSetting(userId: string, key: string) {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            const { data, error } = await this.client
                .from('user_settings')
                .select('*')
                .eq('user_id', userId)
                .eq('setting_key', key)
                .single();

            if (error) {
                if (error.code === 'PGRST116') {
                    // Not found, return null
                    return null;
                }
                this.logger.error(
                    'Failed to get user setting:',
                    (error as any).message || String(error),
                );
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error(
                'Error getting user setting:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Set user setting
     */
    async setUserSetting(
        userId: string,
        key: string,
        value: string,
    ): Promise<UserSettings | null> {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            // Try to update first
            const { data: existing } = await this.client
                .from('user_settings')
                .select('*')
                .eq('user_id', userId)
                .eq('setting_key', key)
                .single();

            if (existing) {
                // Update existing
                const { data, error } = await this.client
                    .from('user_settings')
                    .update({
                        setting_value: value,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', existing.id)
                    .select()
                    .single();

                if (error) {
                    this.logger.error(
                        'Failed to update user setting:',
                        (error as any).message || String(error),
                    );
                    return null;
                }

                return data;
            } else {
                // Insert new
                const { data, error } = await this.client
                    .from('user_settings')
                    .insert([
                        {
                            user_id: userId,
                            setting_key: key,
                            setting_value: value,
                        },
                    ])
                    .select()
                    .single();

                if (error) {
                    this.logger.error(
                        'Failed to create user setting:',
                        (error as any).message || String(error),
                    );
                    return null;
                }

                return data;
            }
        } catch (error) {
            this.logger.error(
                'Error setting user setting:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Get user profile by user ID (raw - returns encrypted data without decryption)
     * Returns the profile data as stored in the database (encrypted access token)
     * Uses service role client to bypass RLS for backend operations
     */
    async getProfileRaw(userId: string): Promise<any | null> {
        if (!this.isDatabaseConnected()) {
            this.logger.warn('Database not connected in getProfileRaw');
            return null;
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('No Supabase client available');
            return null;
        }

        try {
            // Ensure userId is a valid string
            if (!userId || typeof userId !== 'string') {
                this.logger.error(
                    `Invalid userId provided: ${userId} (type: ${typeof userId})`,
                );
                return null;
            }

            // Query profiles table where id matches the authenticated user's ID
            // profile.id should equal auth.users.id from the JWT token
            const { data, error } = await clientToUse
                .from('profiles')
                .select('*')
                .eq('id', userId.trim()) // Trim any whitespace
                .single();

            if (error) {
                if (error.code === 'PGRST116') {
                    // Not found - this is expected if profile doesn't exist
                    this.logger.log(
                        `Profile not found for user ${userId} (PGRST116)`,
                    );
                    return null;
                }

                // Log detailed error information
                this.logger.error(`Failed to get profile for user ${userId}:`, {
                    code: error.code,
                    message: (error as any).message || String(error),
                    details: (error as any).details,
                    hint: (error as any).hint,
                });
                return null;
            }

            if (!data) {
                this.logger.log(
                    `No data returned for user ${userId} (data is null/undefined)`,
                );
                return null;
            }

            // Return raw data without decryption
            return data;
        } catch (error) {
            this.logger.error(
                `Error getting profile for user ${userId}:`,
                error instanceof Error ? error.message : String(error),
                error instanceof Error ? error.stack : undefined,
            );
            return null;
        }
    }

    /**
     * Get user profile by user ID
     * Decrypts sensitive fields (dhan_access_token) before returning
     */
    async getProfile(userId: string): Promise<Profile | null> {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        try {
            // Use service role client if available (bypasses RLS), otherwise use regular client
            // This ensures we can read profiles that were written with service role client
            const clientToUse = this.serviceRoleClient || this.client;

            const { data, error } = await clientToUse
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .single();

            if (error) {
                if (error.code === 'PGRST116') {
                    // Not found, return null
                    return null;
                }
                this.logger.error(
                    'Failed to get profile:',
                    (error as any).message || String(error),
                );
                return null;
            }

            if (!data) {
                return null;
            }

            // Decrypt sensitive fields
            let decryptedAccessToken: string | undefined = undefined;
            if (data.dhan_access_token) {
                try {
                    decryptedAccessToken = await decrypt(
                        data.dhan_access_token,
                    );
                } catch (decryptError) {
                    this.logger.error(
                        `Failed to decrypt access token for user ${userId}:`,
                        decryptError instanceof Error
                            ? decryptError.message
                            : String(decryptError),
                    );
                    // Return undefined instead of empty string to indicate decryption failure
                    // This allows callers to distinguish between "no token" and "decryption failed"
                    decryptedAccessToken = undefined;
                }
            }

            const decryptedProfile: Profile = {
                ...data,
                dhan_access_token: decryptedAccessToken,
                // Client ID doesn't need encryption (less sensitive)
                dhan_client_id: data.dhan_client_id,
            };

            return decryptedProfile;
        } catch (error) {
            this.logger.error(
                'Error getting profile:',
                error instanceof Error ? error.message : String(error),
            );
            return null;
        }
    }

    /**
     * Create or update user profile
     * Encrypts sensitive fields (dhan_access_token) before saving
     */
    async upsertProfile(
        userId: string,
        profileData: {
            dhan_access_token?: string;
            dhan_client_id?: string;
            telegram_chat_id?: string;
        },
    ): Promise<Profile | null> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return null;
        }

        try {
            // Prepare data for database (encrypt sensitive fields)
            const dbData: any = {
                id: userId,
                updated_at: new Date().toISOString(),
            };

            // Encrypt access token if provided
            if (profileData.dhan_access_token !== undefined) {
                try {
                    if (profileData.dhan_access_token) {
                        dbData.dhan_access_token = await encrypt(
                            profileData.dhan_access_token,
                        );
                        this.logger.debug(
                            'Access token encrypted successfully for upsert',
                        );
                    } else {
                        dbData.dhan_access_token = null;
                    }
                } catch (encryptError) {
                    this.logger.error(
                        'Encryption error in upsert:',
                        encryptError,
                    );
                    throw new Error('Failed to encrypt access token');
                }
            }

            // Client ID doesn't need encryption (less sensitive)
            if (profileData.dhan_client_id !== undefined) {
                dbData.dhan_client_id = profileData.dhan_client_id || null;
            }

            // Telegram chat ID doesn't need encryption
            if (profileData.telegram_chat_id !== undefined) {
                dbData.telegram_chat_id = profileData.telegram_chat_id || null;
            }

            // Use service role client for backend operations (bypasses RLS)
            const clientToUse = this.serviceRoleClient || this.client;

            // Set created_at if this is a new profile
            const { data: existing, error: existingError } = await clientToUse
                .from('profiles')
                .select('id')
                .eq('id', userId)
                .single();

            // If profile doesn't exist, set created_at
            if (existingError && existingError.code === 'PGRST116') {
                dbData.created_at = new Date().toISOString();
            } else if (!existing) {
                dbData.created_at = new Date().toISOString();
            }

            this.logger.log(
                `Upserting profile for user ${userId} (profile.id will be set to this user ID)`,
            );

            const { data, error } = await clientToUse
                .from('profiles')
                .upsert(dbData, {
                    onConflict: 'id',
                })
                .select()
                .single();

            if (error) {
                this.logger.error('Failed to upsert profile:', {
                    error: (error as any).message || String(error),
                    code: (error as any).code,
                    details: (error as any).details,
                    hint: (error as any).hint,
                });
                return null;
            }

            if (!data) {
                this.logger.error('Upsert succeeded but no data returned');
                return null;
            }

            // Return decrypted profile
            const decryptedProfile = await this.getProfile(userId);
            if (!decryptedProfile) {
                this.logger.error('Failed to retrieve profile after upsert');
            }
            return decryptedProfile;
        } catch (error) {
            this.logger.error('Error upserting profile:', {
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
            });
            return null;
        }
    }

    /**
     * Update user profile
     * Encrypts sensitive fields (dhan_access_token) before saving
     */
    async updateProfile(
        userId: string,
        profileData: {
            dhan_access_token?: string;
            dhan_client_id?: string;
            dhan_token_validity?: string;
            telegram_chat_id?: string;
        },
    ): Promise<Profile | null> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return null;
        }

        try {
            // Use service role client for backend operations (bypasses RLS)
            const clientToUse = this.serviceRoleClient || this.client;

            // First check if profile exists (without decryption for efficiency)
            const { data: existing, error: checkError } = await clientToUse
                .from('profiles')
                .select('id')
                .eq('id', userId)
                .single();

            // If profile doesn't exist, create it
            if (checkError && checkError.code === 'PGRST116') {
                this.logger.log(
                    `Profile not found for user ${userId}, creating new profile`,
                );
                return await this.upsertProfile(userId, profileData);
            }

            if (checkError) {
                this.logger.error(
                    'Error checking profile existence:',
                    (checkError as any).message || String(checkError),
                );
                // Continue anyway - might be a different error
            }

            // Prepare update data (encrypt sensitive fields)
            const updateData: any = {
                updated_at: new Date().toISOString(),
            };

            // Encrypt access token if provided
            if (profileData.dhan_access_token !== undefined) {
                try {
                    if (profileData.dhan_access_token) {
                        updateData.dhan_access_token = await encrypt(
                            profileData.dhan_access_token,
                        );
                        this.logger.debug(
                            'Access token encrypted successfully',
                        );
                    } else {
                        updateData.dhan_access_token = null;
                    }
                } catch (encryptError) {
                    this.logger.error('Encryption error:', encryptError);
                    throw new Error('Failed to encrypt access token');
                }
            }

            // Client ID doesn't need encryption (less sensitive)
            if (profileData.dhan_client_id !== undefined) {
                updateData.dhan_client_id = profileData.dhan_client_id || null;
            }

            // Token validity doesn't need encryption
            if (profileData.dhan_token_validity !== undefined) {
                updateData.dhan_token_validity =
                    profileData.dhan_token_validity || null;
            }

            // Telegram chat ID doesn't need encryption
            if (profileData.telegram_chat_id !== undefined) {
                updateData.telegram_chat_id =
                    profileData.telegram_chat_id || null;
            }

            // Check if there's anything to update
            if (Object.keys(updateData).length === 1 && updateData.updated_at) {
                this.logger.warn('No fields to update, only updated_at');
                // Still update to refresh timestamp, but return existing profile
                return await this.getProfile(userId);
            }

            this.logger.log(
                `Updating profile for user ${userId} (profile.id should match this user ID)`,
            );

            // Update existing profile
            const { data: updatedData, error: updateError } = await clientToUse
                .from('profiles')
                .update(updateData)
                .eq('id', userId)
                .select()
                .single();

            if (updateError) {
                this.logger.error('Failed to update profile:', {
                    error: (updateError as any).message || String(updateError),
                    code: (updateError as any).code,
                    details: (updateError as any).details,
                    hint: (updateError as any).hint,
                });
                return null;
            }

            if (!updatedData) {
                this.logger.error('Update succeeded but no data returned');
                // Try to fetch the profile anyway using getProfileRaw to avoid RLS issues
                const profileRaw = await this.getProfileRaw(userId);
                if (!profileRaw) {
                    this.logger.error('Failed to fetch profile after update');
                    return null;
                }

                // Decrypt manually
                let decryptedAccessToken: string | undefined = undefined;
                if (profileRaw.dhan_access_token) {
                    try {
                        decryptedAccessToken = await decrypt(
                            profileRaw.dhan_access_token,
                        );
                    } catch (decryptError) {
                        this.logger.warn(
                            'Failed to decrypt access token after update:',
                            decryptError,
                        );
                    }
                }

                return {
                    id: profileRaw.id,
                    dhan_access_token: decryptedAccessToken,
                    dhan_client_id: profileRaw.dhan_client_id || undefined,
                    dhan_token_validity:
                        profileRaw.dhan_token_validity || undefined,
                    created_at: profileRaw.created_at,
                    updated_at: profileRaw.updated_at,
                };
            }

            // Return decrypted profile using getProfileRaw to avoid RLS issues
            const profileRaw = await this.getProfileRaw(userId);
            if (!profileRaw) {
                this.logger.error(
                    'Failed to retrieve updated profile after update',
                );
                return null;
            }

            // Decrypt manually
            let decryptedAccessToken: string | undefined = undefined;
            if (profileRaw.dhan_access_token) {
                try {
                    decryptedAccessToken = await decrypt(
                        profileRaw.dhan_access_token,
                    );
                } catch (decryptError) {
                    this.logger.warn(
                        'Failed to decrypt access token after update:',
                        decryptError,
                    );
                }
            }

            return {
                id: profileRaw.id,
                dhan_access_token: decryptedAccessToken,
                dhan_client_id: profileRaw.dhan_client_id || undefined,
                dhan_token_validity:
                    profileRaw.dhan_token_validity || undefined,
                created_at: profileRaw.created_at,
                updated_at: profileRaw.updated_at,
            };
        } catch (error) {
            this.logger.error('Error updating profile:', {
                error: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
            });
            return null;
        }
    }

    /**
     * Create a new notification for a user
     * Uses service role client to bypass RLS for backend operations
     */
    async createNotification(
        userId: string,
        notificationData: {
            message: string;
            type: 'info' | 'success' | 'warning' | 'error';
            title?: string;
            metadata?: Record<string, any>;
        },
    ): Promise<Notification | null> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return null;
        }

        // Use service role client if available (bypasses RLS)
        // Otherwise fall back to regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!this.serviceRoleClient) {
            this.logger.warn(
                'Service role client not available. Notification creation may fail due to RLS.',
            );
        }

        try {
            const { data, error } = await clientToUse
                .from('notifications')
                .insert({
                    user_id: userId,
                    message: notificationData.message,
                    type: notificationData.type,
                    title: notificationData.title || null,
                    metadata: notificationData.metadata || null,
                })
                .select()
                .single();

            if (error) {
                this.logger.error('Failed to create notification:', error);
                return null;
            }

            this.logger.log(
                `Notification created successfully for user ${userId} (id: ${data?.id})`,
            );

            return data as Notification;
        } catch (error) {
            this.logger.error('Error creating notification:', error);
            return null;
        }
    }

    /**
     * Check if a token expired notification already exists for a user
     * Returns true if a similar notification exists within the last 24 hours
     */
    async hasTokenExpiredNotification(
        userId: string,
        message: string,
    ): Promise<boolean> {
        if (!this.isDatabaseConnected()) {
            return false;
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            // Check for notifications with the same message and type='error' within last 24 hours
            const twentyFourHoursAgo = new Date();
            twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);

            const { data, error } = await clientToUse
                .from('notifications')
                .select('id')
                .eq('user_id', userId)
                .eq('message', message)
                .eq('type', 'error')
                .gte('created_at', twentyFourHoursAgo.toISOString())
                .limit(1);

            if (error) {
                this.logger.debug(
                    `Error checking for existing token expired notification: ${error.message}`,
                );
                return false;
            }

            const exists = data && data.length > 0;
            if (exists) {
                this.logger.debug(
                    `Token expired notification already exists for user ${userId} (within last 24 hours)`,
                );
            }

            return exists;
        } catch (error) {
            this.logger.debug(
                'Error checking for existing token expired notification:',
                error,
            );
            return false;
        }
    }

    /**
     * Get notifications for a user
     * Uses service role client to bypass RLS, but still filters by user_id for security
     */
    async getNotifications(
        userId: string,
        options?: {
            limit?: number;
            offset?: number;
            isRead?: boolean;
            type?: 'info' | 'success' | 'warning' | 'error';
        },
    ): Promise<Notification[]> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return [];
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('Supabase client not available');
            return [];
        }

        if (!this.serviceRoleClient) {
            this.logger.warn(
                'Service role client not available. Notification fetching may fail due to RLS.',
            );
        }

        try {
            // Validate userId
            if (!userId || typeof userId !== 'string') {
                this.logger.error(
                    `Invalid userId provided: ${userId} (type: ${typeof userId})`,
                );
                return [];
            }

            this.logger.debug(
                `Fetching notifications for user: ${userId} (using ${this.serviceRoleClient ? 'service role' : 'regular'} client)`,
            );

            // Query all notifications - the service role client ensures we bypass RLS
            // and get immediate read-after-write consistency
            let query = clientToUse
                .from('notifications')
                .select('*')
                .eq('user_id', userId.trim()) // Trim any whitespace
                .order('created_at', { ascending: false });

            if (options?.isRead !== undefined) {
                query = query.eq('is_read', options.isRead);
            }

            if (options?.type) {
                query = query.eq('type', options.type);
            }

            if (options?.limit) {
                query = query.limit(options.limit);
            }

            if (options?.offset) {
                query = query.range(
                    options.offset,
                    options.offset + (options.limit || 50) - 1,
                );
            }

            // Execute query - service role client ensures we read from primary database
            // This provides immediate read-after-write consistency
            const queryStartTime = Date.now();
            const { data, error } = await query;
            const queryDuration = Date.now() - queryStartTime;

            this.logger.debug(
                `Notification query completed in ${queryDuration}ms for user: ${userId}`,
            );

            if (error) {
                this.logger.error(
                    `Failed to get notifications: ${error.message || error}`,
                    error,
                );
                return [];
            }

            const notifications = (data || []) as Notification[];
            this.logger.debug(
                `Successfully fetched ${notifications.length} notifications for user: ${userId}`,
            );

            // Sort by created_at descending to ensure newest first (in case of any ordering issues)
            const sortedNotifications = notifications.sort((a, b) => {
                const timeA = a.created_at
                    ? new Date(a.created_at).getTime()
                    : 0;
                const timeB = b.created_at
                    ? new Date(b.created_at).getTime()
                    : 0;
                return timeB - timeA;
            });

            return sortedNotifications;
        } catch (error: any) {
            // Catch all errors including network errors, database connection errors, etc.
            const errorMessage =
                error?.message || error?.toString() || 'Unknown error';
            this.logger.error(
                `Error getting notifications: ${errorMessage}`,
                error,
            );
            return [];
        }
    }

    /**
     * Get all profiles with non-null access tokens
     * Uses service role client to bypass RLS
     */
    async getAllProfilesWithTokens(): Promise<{ id: string; dhan_access_token: string }[]> {
        if (!this.isDatabaseConnected()) return [];

        const clientToUse = this.serviceRoleClient || this.client;
        if (!clientToUse) return [];

        try {
            const { data, error } = await clientToUse
                .from('profiles')
                .select('id, dhan_access_token')
                .not('dhan_access_token', 'is', null);

            if (error) {
                this.logger.error(`Failed to get profiles with tokens: ${error.message}`);
                return [];
            }

            return data || [];
        } catch (error: any) {
            this.logger.error('Error fetching profiles with tokens:', error);
            return [];
        }
    }

    /**
     * Mark notification as read
     * Uses service role client to bypass RLS, but still filters by user_id for security
     */
    async markNotificationAsRead(
        notificationId: string,
        userId: string,
    ): Promise<Notification | null> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return null;
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('Supabase client not available');
            return null;
        }

        try {
            const { data, error } = await clientToUse
                .from('notifications')
                .update({
                    is_read: true,
                    read_at: new Date().toISOString(),
                })
                .eq('id', notificationId)
                .eq('user_id', userId.trim()) // Ensure user owns the notification
                .select()
                .single();

            if (error) {
                this.logger.error(
                    'Failed to mark notification as read:',
                    error,
                );
                return null;
            }

            return data as Notification;
        } catch (error) {
            this.logger.error('Error marking notification as read:', error);
            return null;
        }
    }

    /**
     * Mark all notifications as read for a user
     * Uses service role client to bypass RLS, but still filters by user_id for security
     */
    async markAllNotificationsAsRead(userId: string): Promise<boolean> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return false;
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('Supabase client not available');
            return false;
        }

        try {
            const { error } = await clientToUse
                .from('notifications')
                .update({
                    is_read: true,
                    read_at: new Date().toISOString(),
                })
                .eq('user_id', userId.trim())
                .eq('is_read', false);

            if (error) {
                this.logger.error(
                    'Failed to mark all notifications as read:',
                    error,
                );
                return false;
            }

            return true;
        } catch (error) {
            this.logger.error(
                'Error marking all notifications as read:',
                error,
            );
            return false;
        }
    }

    /**
     * Delete a notification
     * Uses service role client to bypass RLS, but still filters by user_id for security
     */
    async deleteNotification(
        notificationId: string,
        userId: string,
    ): Promise<boolean> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return false;
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('Supabase client not available');
            return false;
        }

        try {
            const { error } = await clientToUse
                .from('notifications')
                .delete()
                .eq('id', notificationId)
                .eq('user_id', userId.trim()); // Ensure user owns the notification

            if (error) {
                this.logger.error('Failed to delete notification:', error);
                return false;
            }

            return true;
        } catch (error) {
            this.logger.error('Error deleting notification:', error);
            return false;
        }
    }

    /**
     * Get unread notification count for a user
     * Uses service role client to bypass RLS, but still filters by user_id for security
     */
    async getUnreadNotificationCount(userId: string): Promise<number> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return 0;
        }

        // Use service role client if available (bypasses RLS), otherwise use regular client
        const clientToUse = this.serviceRoleClient || this.client;

        if (!clientToUse) {
            this.logger.error('Supabase client not available');
            return 0;
        }

        try {
            const { count, error } = await clientToUse
                .from('notifications')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', userId.trim())
                .eq('is_read', false);

            if (error) {
                this.logger.error(
                    'Failed to get unread notification count:',
                    error,
                );
                return 0;
            }

            return count || 0;
        } catch (error) {
            this.logger.error(
                'Error getting unread notification count:',
                error,
            );
            return 0;
        }
    }

    /**
     * Search symbols from the database
     * Returns top 20 symbols matching the query, or top 20 active symbols if query is empty
     */
    async searchSymbols(query?: string): Promise<SymbolData[]> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            let supabaseQuery = clientToUse
                .from('symbols')
                .select('*');

            if (query && query.trim() !== '') {
                // Search by symbol name
                supabaseQuery = supabaseQuery.ilike('symbol', `%${query.trim()}%`);
            } else {
                // If no query, prioritize those with automation enabled
                supabaseQuery = supabaseQuery.order('automation_enabled', { ascending: false });
            }

            // Always order by symbol name alphabetically as secondary sort
            supabaseQuery = supabaseQuery.order('symbol', { ascending: true }).limit(20);

            const { data, error } = await supabaseQuery;

            if (error) {
                this.logger.error('Failed to search symbols:', error);
                return [];
            }

            return (data || []) as SymbolData[];
        } catch (error) {
            this.logger.error('Error searching symbols:', error);
            return [];
        }
    }

    /**
     * Get Option Contracts for a given underlying symbol
     * Filters by expiry date strictly based on the provided month and week
     */
    async getOptionContracts(
        symbolId: string,
        month: number, // 1-12
        year: number,
        weekOfMonth?: number, // 1-5 (optional)
    ): Promise<Omit<OptionContract, 'security_id'>[]> {
        if (!this.isDatabaseConnected()) {
            this.logger.error('Database not connected');
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            // Build the start and end date for the requested month
            const startDate = new Date(year, month - 1, 1);
            const endDate = new Date(year, month, 0); // Last day of the month

            // Format dates as YYYY-MM-DD for Supabase query
            const startStr = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-01`;
            const endStr = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;

            // Only fetch from today onwards
            const today = new Date();
            const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            const effectiveStartStr = startStr < todayStr ? todayStr : startStr;

            let query = clientToUse
                .from('option_contracts')
                .select(`
                    id, 
                    underlying_symbol_id, 
                    strike_price, 
                    option_type, 
                    expiry_date, 
                    exchange_token, 
                    lot_size, 
                    is_active, 
                    created_at, 
                    last_refreshed_at, 
                    symbol_name, 
                    display_name, 
                    instrument, 
                    underlying_symbol, 
                    instrument_type, 
                    expiry_flag
                `)
                .eq('underlying_symbol_id', symbolId)
                .eq('is_active', true)
                .gte('expiry_date', effectiveStartStr)
                .lte('expiry_date', endStr)
                .order('expiry_date', { ascending: true })
                .order('strike_price', { ascending: true });

            const { data, error } = await query;

            if (error) {
                this.logger.error('Error fetching option contracts:', error);
                return [];
            }

            if (!data || data.length === 0) {
                return [];
            }

            let filteredData = data;

            // Apply week of month filter if provided
            if (weekOfMonth) {
                // Group by expiry date to find distinct expiry dates in the month
                const distinctExpiries = [...new Set(data.map(d => d.expiry_date))].sort();

                // Select the nth expiry date in that month (1-indexed)
                if (weekOfMonth <= distinctExpiries.length) {
                    const targetExpiry = distinctExpiries[weekOfMonth - 1];
                    filteredData = data.filter(d => d.expiry_date === targetExpiry);
                } else {
                    // If requested week is out of range, return empty
                    return [];
                }
            }

            return filteredData as Omit<OptionContract, 'security_id'>[];
        } catch (error) {
            this.logger.error('Unexpected error fetching option contracts:', error);
            return [];
        }
    }

    /**
     * Bulk store candles in the database
     */
    async storeCandles(candles: Candle[]) {
        if (!this.isDatabaseConnected() || candles.length === 0) {
            return null;
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            const { data, error } = await clientToUse
                .from('candles')
                .upsert(candles, {
                    onConflict: 'symbol_id,interval,timestamp',
                })
                .select();

            if (error) {
                this.logger.error('Failed to store candles:', error.message);
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error('Error storing candles:', error);
            return null;
        }
    }

    /**
     * Store zones in the database
     */
    async storeZones(zones: Zone[]) {
        if (!this.isDatabaseConnected() || zones.length === 0) {
            return null;
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            const { data, error } = await clientToUse
                .from('zones')
                .insert(zones)
                .select();

            if (error) {
                this.logger.error('Failed to store zones:', error.message);
                return null;
            }

            return data;
        } catch (error) {
            this.logger.error('Error storing zones:', error);
            return null;
        }
    }

    /**
     * Get all candles for a specific session sorted by timestamp
     */
    async getCandlesForSession(sessionId: string, symbolId: string, timeframe: string = '5'): Promise<Candle[]> {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            // Fetch candles for the given symbol and interval
            // We'll rely on the caller to handle time range filtering if they have it, 
            // but for Zones we just need the candles for the relevant session day.
            const { data, error } = await clientToUse
                .from('candles')
                .select('*')
                .eq('symbol_id', symbolId)
                .eq('interval', timeframe)
                .order('timestamp', { ascending: true });

            if (error) {
                this.logger.error('Failed to fetch candles for session:', error.message);
                return [];
            }

            return data || [];
        } catch (error) {
            this.logger.error('Error fetching candles:', error);
            return [];
        }
    }

    /**
     * Get the last N candles for a specific symbol sorted by timestamp descending
     * @param sinceUtc - Optional timestamp filter. If provided, fetches candles strictly ON OR AFTER this time.
     */
    async getLastNCandles(symbolId: string, limit: number, timeframe: string = '5', sinceUtc?: string): Promise<Candle[]> {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            let query = clientToUse
                .from('candles')
                .select('*')
                .eq('symbol_id', symbolId)
                .eq('interval', timeframe);

            // Important: If sinceUtc is provided, ONLY look at candles from that point forward
            // Because we still want chronological order matching, we flip the order logic when sinceUtc is present 
            // to fetch the FIRST `n` candles after the start time, rather than the LAST `n` candles in the database.
            if (sinceUtc) {
                query = query.gte('timestamp', sinceUtc).order('timestamp', { ascending: true });
            } else {
                query = query.order('timestamp', { ascending: false });
            }

            const { data, error } = await query.limit(limit);

            if (error) {
                this.logger.error('Failed to fetch candles:', error.message);
                return [];
            }

            // If we fetched descending (latest overall), reverse them to be chronological.
            // If we fetched ascending (first after sinceUtc), they are already chronological.
            return sinceUtc ? (data || []) : (data || []).reverse();
        } catch (error) {
            this.logger.error('Error fetching candles:', error);
            return [];
        }
    }

    /**
     * Get symbol data and session details by session ID
     */
    async getSymbolDataBySessionId(sessionId: string): Promise<(SymbolData & { user_id: string; started_at: string; ended_at: string | null; state: string | null; search_zone_started_at: string | null }) | null> {
        if (!this.isDatabaseConnected()) {
            return null;
        }

        const clientToUse = this.serviceRoleClient || this.client;
        const isUsingServiceRole = !!this.serviceRoleClient;

        try {
            // Join trading_sessions with symbols
            // First get the session
            const { data: session, error: sessionError } = await clientToUse
                .from('trading_sessions')
                .select('symbol_id, user_id, started_at, ended_at, state, search_zone_started_at')
                .eq('id', sessionId)
                .single();

            if (sessionError || !session) {
                this.logger.error(`Session not found: ${sessionId}. User role client: ${isUsingServiceRole}. Error: ${JSON.stringify(sessionError)}`);
                return null;
            }

            // Now get the symbol data
            const { data: symbol, error: symbolError } = await clientToUse
                .from('symbols')
                .select('*')
                .or(`id.eq.${session.symbol_id},symbol.eq.${session.symbol_id}`)
                .single();

            if (symbolError || !symbol) {
                this.logger.error(`Symbol not found for ID: ${session.symbol_id}`);
                return null;
            }

            return {
                ...symbol,
                user_id: session.user_id,
                started_at: session.started_at,
                ended_at: session.ended_at,
                state: session.state,
                search_zone_started_at: session.search_zone_started_at
            } as SymbolData & { user_id: string; started_at: string; ended_at: string | null; state: string | null; search_zone_started_at: string | null; };
        } catch (error) {
            this.logger.error('Error getting symbol data by session ID:', error);
            return null;
        }
    }

    /**
     * Get the SL Limit size defined in the strategies table for a specific session
     */
    async getStrategySLLimitForSession(sessionId: string): Promise<number> {
        if (!this.isDatabaseConnected()) {
            return 40; // Fallback
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            const { data: session, error: sessionError } = await clientToUse
                .from('trading_sessions')
                .select(`
                    strategy_instance:strategy_instance_id (
                        strategy:strategy_id (
                            sl_limit_spot
                        )
                    )
                `)
                .eq('id', sessionId)
                .single();

            if (sessionError || !session) {
                this.logger.error(`Error fetching session strategy details: ${sessionError?.message}`);
                return 40;
            }

            // Extract nested sl_limit_spot correctly matching our schema shape
            const instance = Array.isArray(session.strategy_instance) ? session.strategy_instance[0] : session.strategy_instance;
            const strategy = instance ? (Array.isArray(instance.strategy) ? instance.strategy[0] : instance.strategy) : null;

            const limit = strategy?.sl_limit_spot;

            if (typeof limit === 'number') {
                return limit;
            }

            this.logger.warn(`sl_limit_spot not found or invalid for session ${sessionId}, falling back to 40`);
            return 40;

        } catch (error) {
            this.logger.error('Exception fetching strategy SL limit:', error);
            return 40; // Fallback safe default
        }
    }

    /**
     * Get all zones for a specific session
     */
    async getZonesForSession(sessionId: string): Promise<Zone[]> {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            const { data, error } = await clientToUse
                .from('zones')
                .select('*')
                .eq('trading_session_id', sessionId)
                .eq('is_active', true);

            if (error) {
                this.logger.error('Failed to fetch zones for session:', error.message);
                return [];
            }

            return data || [];
        } catch (error) {
            this.logger.error('Error fetching zones:', error);
            return [];
        }
    }

    /**
     * Get the most recently created zone group for a session
     * Useful for finding the last evaluated range even if the zone is already consumed
     */
    async getLastZoneGroupForSession(sessionId: string): Promise<Zone[]> {
        if (!this.isDatabaseConnected()) {
            return [];
        }

        const clientToUse = this.serviceRoleClient || this.client;

        try {
            // First, get the most recent zone's group ID
            const { data: latestZone, error: latestError } = await clientToUse
                .from('zones')
                .select('zone_group_id')
                .eq('trading_session_id', sessionId)
                .order('end_time', { ascending: false })
                .limit(1)
                .single();

            if (latestError) {
                if (latestError.code === 'PGRST116') {
                    // No zones found, which is completely fine (it's the first execution)
                    return [];
                }
                this.logger.error('Failed to fetch latest zone for session:', latestError.message);
                return [];
            }

            if (!latestZone || !latestZone.zone_group_id) {
                return [];
            }

            // Now get all zones in that group (typically the HIGH and LOW pair)
            const { data: groupZones, error: groupError } = await clientToUse
                .from('zones')
                .select('*')
                .eq('zone_group_id', latestZone.zone_group_id);

            if (groupError) {
                this.logger.error('Failed to fetch zone group:', groupError.message);
                return [];
            }

            return groupZones || [];
        } catch (error) {
            this.logger.error('Error fetching last zone group:', error);
            return [];
        }
    }
}
