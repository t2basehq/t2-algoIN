/**
 * Profile Controller
 * Handles user profile operations, specifically DhanHQ credentials
 */

import {
    Controller,
    Get,
    Put,
    Body,
    UseGuards,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SupabaseService } from '../services/supabase.service.js';

interface DhanCredentialsDto {
    dhan_access_token?: string;
    dhan_client_id?: string;
}

interface DhanCredentialsResponse {
    success: boolean;
    data?: {
        dhan_access_token?: string;
        dhan_client_id?: string;
    };
    message?: string;
    timestamp: string;
}

@ApiTags('Profile')
@Controller('api/v1/profile')
@UseGuards(SupabaseAuthGuard)
@ApiBearerAuth()
export class ProfileController {
    private readonly logger = new Logger(ProfileController.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * GET /api/v1/profile/dhan-credentials
     * Get current user's DhanHQ credentials (returns encrypted data)
     */
    @Get('dhan-credentials')
    @ApiOperation({
        summary: 'Get DhanHQ credentials',
        description:
            "Retrieves the current authenticated user's DhanHQ access token and client ID from their profile. Returns encrypted access token (not decrypted).",
    })
    @ApiResponse({
        status: 200,
        description: 'DhanHQ credentials retrieved successfully (encrypted)',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Invalid or missing authentication token',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async getDhanCredentials(
        @CurrentUserId() userId: string,
    ): Promise<DhanCredentialsResponse> {
        try {
            this.logger.log(`Fetching DhanHQ credentials for user: ${userId}`);

            // Get raw profile data (encrypted, not decrypted)
            const profile = await this.supabaseService.getProfileRaw(userId);

            if (!profile) {
                return {
                    success: true,
                    data: {
                        dhan_access_token: undefined,
                        dhan_client_id: undefined,
                    },
                    message: 'No profile found. Credentials not set.',
                    timestamp: new Date().toISOString(),
                };
            }

            return {
                success: true,
                data: {
                    dhan_access_token: profile.dhan_access_token || undefined,
                    dhan_client_id: profile.dhan_client_id || undefined,
                },
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            this.logger.error('Error fetching DhanHQ credentials:', error);
            throw new HttpException(
                'Failed to fetch DhanHQ credentials',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * PUT /api/v1/profile/dhan-credentials
     * Update current user's DhanHQ credentials
     */
    @Put('dhan-credentials')
    @ApiOperation({
        summary: 'Update DhanHQ credentials',
        description:
            "Updates the current authenticated user's DhanHQ access token and/or client ID in their profile.",
    })
    @ApiResponse({
        status: 200,
        description: 'DhanHQ credentials updated successfully',
    })
    @ApiResponse({
        status: 400,
        description: 'Bad request - Invalid input data',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Invalid or missing authentication token',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async updateDhanCredentials(
        @CurrentUserId() userId: string,
        @Body() credentials: DhanCredentialsDto,
    ): Promise<DhanCredentialsResponse> {
        try {
            this.logger.log(`Updating DhanHQ credentials for user: ${userId}`);

            // Validate input
            if (!credentials.dhan_access_token && !credentials.dhan_client_id) {
                throw new HttpException(
                    'At least one credential (dhan_access_token or dhan_client_id) must be provided',
                    HttpStatus.BAD_REQUEST,
                );
            }

            // Check if profile exists to see if client_id is already set
            // Use getProfileRaw to check if client_id exists (we only need to check, not decrypt)
            const existingProfileRaw =
                await this.supabaseService.getProfileRaw(userId);

            // Prepare update data (only include provided fields)
            const updateData: {
                dhan_access_token?: string;
                dhan_client_id?: string;
            } = {};

            if (credentials.dhan_access_token !== undefined) {
                updateData.dhan_access_token = credentials.dhan_access_token;
            }

            // Only update client_id if:
            // 1. It's provided in the request AND
            // 2. It doesn't already exist in the database (first time save)
            if (credentials.dhan_client_id !== undefined) {
                if (!existingProfileRaw?.dhan_client_id) {
                    // First time - allow setting client_id
                    updateData.dhan_client_id = credentials.dhan_client_id;
                } else {
                    // Client ID already exists - ignore the update (don't allow changing it)
                    this.logger.log(
                        `Client ID already exists for user ${userId}, ignoring update`,
                    );
                }
            }

            // Validate that we have at least one field to update
            if (Object.keys(updateData).length === 0) {
                this.logger.warn(`No fields to update for user ${userId}`);
                // Return existing profile (raw/encrypted) if nothing to update
                if (existingProfileRaw) {
                    return {
                        success: true,
                        data: {
                            dhan_access_token:
                                existingProfileRaw.dhan_access_token ||
                                undefined,
                            dhan_client_id:
                                existingProfileRaw.dhan_client_id || undefined,
                        },
                        message: 'No changes to update',
                        timestamp: new Date().toISOString(),
                    };
                }
                throw new HttpException(
                    'No credentials provided to update',
                    HttpStatus.BAD_REQUEST,
                );
            }

            this.logger.log(
                `Updating profile for user ${userId} with fields: ${Object.keys(updateData).join(', ')}`,
            );

            const updatedProfile = await this.supabaseService.updateProfile(
                userId,
                updateData,
            );

            if (!updatedProfile) {
                this.logger.error(
                    `Failed to update profile for user ${userId} - updateProfile returned null`,
                );
                throw new HttpException(
                    'Failed to update DhanHQ credentials. Please check server logs for details.',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            // Get raw profile data (encrypted) to return in response
            const updatedProfileRaw =
                await this.supabaseService.getProfileRaw(userId);

            if (!updatedProfileRaw) {
                this.logger.error(
                    `Failed to retrieve updated profile for user ${userId}`,
                );
                throw new HttpException(
                    'Failed to retrieve updated DhanHQ credentials',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            this.logger.log(
                `Successfully updated DhanHQ credentials for user: ${userId}`,
            );

            return {
                success: true,
                data: {
                    dhan_access_token:
                        updatedProfileRaw.dhan_access_token || undefined,
                    dhan_client_id:
                        updatedProfileRaw.dhan_client_id || undefined,
                },
                message: 'DhanHQ credentials updated successfully',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error updating DhanHQ credentials:', error);
            throw new HttpException(
                'Failed to update DhanHQ credentials',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * GET /api/v1/profile/dhan-profile
     * Get DhanHQ profile data from Dhan API
     */
    @Get('dhan-profile')
    @ApiOperation({
        summary: 'Get DhanHQ profile data',
        description:
            "Fetches profile data from DhanHQ API using the user's access token.",
    })
    @ApiResponse({
        status: 200,
        description: 'DhanHQ profile data retrieved successfully',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Invalid or missing authentication token',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async getDhanProfile(@CurrentUserId() userId: string): Promise<any> {
        try {
            this.logger.log(`Fetching DhanHQ profile for user: ${userId}`);

            // Get user's Dhan credentials
            const profile = await this.supabaseService.getProfile(userId);

            if (!profile || !profile.dhan_access_token) {
                throw new HttpException(
                    'DhanHQ access token not found. Please set your credentials first.',
                    HttpStatus.BAD_REQUEST,
                );
            }

            // Make request to Dhan API
            const dhanApiUrl = 'https://api.dhan.co/v2/profile';
            const response = await fetch(dhanApiUrl, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'access-token': profile.dhan_access_token,
                },
            });

            if (!response.ok) {
                const errorText = await response.text();
                this.logger.error(
                    `DhanHQ API error: ${response.status} - ${errorText}`,
                );
                throw new HttpException(
                    `DhanHQ API error: ${response.status} - ${errorText}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            const data = await response.json();

            return {
                success: true,
                data: data,
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error fetching DhanHQ profile:', error);
            throw new HttpException(
                'Failed to fetch DhanHQ profile',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
