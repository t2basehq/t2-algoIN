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
        if (supabaseConfig.url && supabaseConfig.anonKey) {
            // Use anon key for JWT verification (can verify user tokens)
            // The anon key is safe to use here as it only verifies tokens, doesn't bypass RLS
            this.supabaseClient = createClient(
                supabaseConfig.url,
                supabaseConfig.anonKey,
                {
                    auth: {
                        autoRefreshToken: false,
                        persistSession: false,
                    },
                },
            );
            this.logger.log('Supabase auth guard initialized');
        } else {
            this.logger.warn(
                'Supabase not configured - auth guard will not work',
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
                // Handle expired tokens more gracefully (common case, not an error)
                const isExpired = error.message.includes('expired') || 
                                 error.message.includes('token is expired');
                
                if (isExpired) {
                    // Expired tokens are expected - log at debug level only
                    this.logger.debug(`Token expired: ${error.message}`);
                } else {
                    // Other token errors are logged as warnings
                    this.logger.warn(`Token verification failed: ${error.message}`);
                }
                
                throw new UnauthorizedException(
                    `Invalid token: ${error.message}`,
                );
            }

            if (!user) {
                this.logger.warn('No user found in token');
                throw new UnauthorizedException('Invalid or expired token');
            }

            // Attach user to request object for use in controllers
            (request as any).user = user;
            (request as any).userId = user.id;

            this.logger.debug(`User authenticated: ${user.id} (${user.email})`);
            return true;
        } catch (error) {
            // If it's already an UnauthorizedException, just re-throw it
            // Don't log it again as an error since we've already logged it above
            if (error instanceof UnauthorizedException) {
                throw error;
            }
            
            // Only log unexpected errors with full stack trace
            this.logger.error('Unexpected error verifying token:', error);
            throw new UnauthorizedException('Token verification failed');
        }
    }
}
