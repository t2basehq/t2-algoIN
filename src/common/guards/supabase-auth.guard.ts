/**
 * Supabase Authentication Guard
 * Extracts and validates user from Supabase JWT token
 *
 * This guard verifies the JWT token sent from the frontend and extracts the user information.
 * The token should be sent in the Authorization header as: "Bearer <token>"
 */

import {
    Injectable,
    CanActivate,
    ExecutionContext,
    UnauthorizedException,
    Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../../config/config.js';

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
    private readonly logger = new Logger(SupabaseAuthGuard.name);
    private supabaseClient: SupabaseClient | null = null;
    
    // Track recent expired tokens to prevent log spam (hash -> timestamp)
    private readonly recentExpiredTokens = new Map<string, number>();
    private readonly EXPIRED_TOKEN_COOLDOWN_MS = 60000; // 60 seconds

    constructor() {
        const supabaseConfig = config.supabase;
        const url = supabaseConfig.url?.trim() || '';
        const anonKey = supabaseConfig.anonKey?.trim() || '';

        // Log configuration status for debugging
        if (!url) {
            this.logger.warn(
                'SUPABASE_URL not found. Checked: SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL',
            );
        }
        if (!anonKey) {
            this.logger.warn(
                'SUPABASE_ANON_KEY not found. Checked: SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY',
            );
        }

        if (url && anonKey) {
            // Normalize URL: remove trailing slashes
            const normalizedUrl = url.replace(/\/+$/, '');

            // Validate Supabase URL format
            if (
                !normalizedUrl.startsWith('https://') ||
                !normalizedUrl.includes('.supabase.co')
            ) {
                this.logger.error(
                    `Invalid Supabase URL format: ${normalizedUrl}. Expected format: https://xxxxx.supabase.co`,
                );
                return;
            }

            // Use anon key for JWT verification (can verify user tokens)
            // The anon key is safe to use here as it only verifies tokens, doesn't bypass RLS
            try {
                this.supabaseClient = createClient(normalizedUrl, anonKey, {
                    auth: {
                        autoRefreshToken: false,
                        persistSession: false,
                    },
                });
                this.logger.log(
                    `Supabase auth guard initialized with URL: ${normalizedUrl.substring(0, 30)}...`,
                );
            } catch (error) {
                this.logger.error(
                    'Failed to initialize Supabase client:',
                    error instanceof Error ? error.message : String(error),
                );
            }
        } else {
            this.logger.warn(
                'Supabase not configured - auth guard will not work. Missing URL or ANON_KEY.',
            );
        }
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        if (!this.supabaseClient) {
            this.logger.error('Supabase client not initialized');
            throw new UnauthorizedException(
                'Authentication service configuration error',
            );
        }

        const request = context.switchToHttp().getRequest<Request>();
        const authHeader = request.headers.authorization;

        if (!authHeader) {
            throw new UnauthorizedException('No authorization token provided');
        }

        // Extract Bearer token
        const token = authHeader.replace('Bearer ', '').trim();
        if (!token) {
            throw new UnauthorizedException(
                'Invalid authorization token format',
            );
        }

        // 1. OPTIMIZATION: Local JWT Decode Pre-Check
        try {
            const parts = token.split('.');
            if (parts.length === 3) {
                const payloadStr = Buffer.from(parts[1], 'base64').toString('utf-8');
                const payload = JSON.parse(payloadStr);

                // If explicitly expired based on local payload, reject immediately
                if (payload.exp && payload.exp * 1000 < Date.now()) {
                    this.handleExpiredTokenLog(token, 'Local decode: token is expired');
                    throw new UnauthorizedException('TOKEN_EXPIRED');
                }
            }
        } catch (e) {
            // Silently ignore decode errors; Supabase will catch format errors
        }

        try {
            // Verify the JWT token with Supabase
            // getUser() verifies the token and returns the user if valid
            const {
                data: { user },
                error,
            } = await this.supabaseClient.auth.getUser(token);

            if (error) {
                // Check if error message indicates HTML response (configuration issue)
                const errorMessage = error.message || String(error);
                const isHtmlResponse =
                    errorMessage.includes('Unexpected token') &&
                    errorMessage.includes('is not valid JSON');

                if (isHtmlResponse) {
                    const currentUrl = config.supabase.url || 'NOT SET';
                    const hasSupabaseUrl = !!process.env.SUPABASE_URL;
                    const hasNextPublicUrl =
                        !!process.env.NEXT_PUBLIC_SUPABASE_URL;

                    this.logger.error(
                        'Supabase returned HTML instead of JSON. This usually means:',
                    );
                    this.logger.error(
                        '1. SUPABASE_URL is incorrect or malformed',
                    );
                    this.logger.error(
                        '2. Supabase instance is down or unreachable',
                    );
                    this.logger.error(
                        `3. Current URL: ${currentUrl.substring(0, 50)}${currentUrl.length > 50 ? '...' : ''}`,
                    );
                    this.logger.error(
                        `4. Environment variables: SUPABASE_URL=${hasSupabaseUrl ? 'SET' : 'NOT SET'}, NEXT_PUBLIC_SUPABASE_URL=${hasNextPublicUrl ? 'SET' : 'NOT SET'}`,
                    );
                    throw new UnauthorizedException(
                        'Authentication service configuration error',
                    );
                }

                // Handle expired tokens gracefully
                const isExpired =
                    errorMessage.includes('token is expired') ||
                    errorMessage.includes('JWT expired') ||
                    errorMessage.includes('expired');

                if (isExpired) {
                    this.handleExpiredTokenLog(token, errorMessage);
                    throw new UnauthorizedException('TOKEN_EXPIRED');
                } else {
                    // Other token errors are logged as warnings
                    this.logger.warn(`Token verification failed: ${errorMessage}`);
                    throw new UnauthorizedException('Invalid token');
                }
            }

            if (!user) {
                this.logger.warn('No user found in token');
                throw new UnauthorizedException('Invalid token');
            }

            // Attach user to request object for use in controllers
            (request as any).user = user;
            (request as any).userId = user.id;

            return true;
        } catch (error) {
            // If it's already an UnauthorizedException, just re-throw it
            if (error instanceof UnauthorizedException) {
                throw error;
            }

            // Check for HTML response in unexpected errors
            const errorMessage =
                error instanceof Error ? error.message : String(error);
            if (
                errorMessage.includes('Unexpected token') &&
                errorMessage.includes('is not valid JSON')
            ) {
                this.logger.error(
                    'Supabase configuration error: Received HTML instead of JSON',
                );
                this.logger.error(
                    `Please verify SUPABASE_URL is correct: ${config.supabase.url}`,
                );
                throw new UnauthorizedException(
                    'Authentication service configuration error',
                );
            }

            // Only log unexpected errors with full stack trace
            this.logger.error('Unexpected error verifying token:', error);
            throw new UnauthorizedException('Invalid token');
        }
    }

    /**
     * Handles expired token logging with a debounce to prevent log flooding
     */
    private handleExpiredTokenLog(token: string, message: string): void {
        const now = Date.now();
        // Use a simple hash/substring as identifiers for memory limits
        const tokenHash = token.substring(token.length - 20); 
        
        const lastLogged = this.recentExpiredTokens.get(tokenHash);

        if (!lastLogged || (now - lastLogged) > this.EXPIRED_TOKEN_COOLDOWN_MS) {
            this.logger.debug(`Token expired: ${message}`);
            this.recentExpiredTokens.set(tokenHash, now);
        }

        // Periodically clean up map to prevent memory leaks over days/months
        if (this.recentExpiredTokens.size > 1000) {
            this.recentExpiredTokens.clear();
        }
    }
}
