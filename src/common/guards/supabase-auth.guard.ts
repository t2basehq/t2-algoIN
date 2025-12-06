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
                'Authentication service not configured',
            );
        }

        const request = context.switchToHttp().getRequest<Request>();
        const authHeader = request.headers.authorization;

        if (!authHeader) {
            this.logger.warn('No authorization header found');
            throw new UnauthorizedException('No authorization token provided');
        }

        // Extract Bearer token
        const token = authHeader.replace('Bearer ', '').trim();
        if (!token) {
            this.logger.warn('No token found in authorization header');
            throw new UnauthorizedException(
                'Invalid authorization token format',
            );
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
                        'Authentication service configuration error. Please check SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL environment variable.',
                    );
                }

                // Handle expired tokens more gracefully (common case, not an error)
                const isExpired =
                    errorMessage.includes('expired') ||
                    errorMessage.includes('token is expired');

                if (isExpired) {
                    // Expired tokens are expected - log at debug level only
                    this.logger.debug(`Token expired: ${errorMessage}`);
                } else {
                    // Other token errors are logged as warnings
                    this.logger.warn(
                        `Token verification failed: ${errorMessage}`,
                    );
                }

                throw new UnauthorizedException(
                    `Invalid token: ${errorMessage}`,
                );
            }

            if (!user) {
                this.logger.warn('No user found in token');
                throw new UnauthorizedException('Invalid or expired token');
            }

            // Attach user to request object for use in controllers
            (request as any).user = user;
            (request as any).userId = user.id;

            return true;
        } catch (error) {
            // If it's already an UnauthorizedException, just re-throw it
            // Don't log it again as an error since we've already logged it above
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
                    'Authentication service configuration error. Please check SUPABASE_URL environment variable.',
                );
            }

            // Only log unexpected errors with full stack trace
            this.logger.error('Unexpected error verifying token:', error);
            throw new UnauthorizedException('Token verification failed');
        }
    }
}
