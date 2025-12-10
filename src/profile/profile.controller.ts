/**
 * Profile API Controller
 * Handles user profile operations including DhanHQ credentials management
 */

import {
    Controller,
    Get,
    Put,
    Patch,
    Body,
    HttpException,
    HttpStatus,
    Logger,
    UseGuards,
    Header,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiOkResponse,
    ApiBearerAuth,
} from '@nestjs/swagger';
import { SupabaseService } from '../services/supabase.service.js';
import { TelegramNotificationService } from '../services/telegram-notification.service.js';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard.js';
import { CurrentUserId } from '../common/decorators/current-user.decorator.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';
import { config } from '../config/config.js';
import { decrypt } from '../common/utils/encryption.util.js';

interface DhanCredentialsResponseDto {
    success: boolean;
    data: {
        dhan_access_token?: string;
        dhan_client_id?: string;
        dhan_token_validity?: string;
    };
    message?: string;
    timestamp: string;
}

interface UpdateDhanCredentialsDto {
    dhan_access_token?: string;
    dhan_client_id?: string;
    dhan_token_validity?: string;
}

interface DhanProfileResponseDto {
    success: boolean;
    data: any;
    timestamp: string;
}

@ApiTags('Profile')
@Controller('api/v1/profile')
@UseGuards(SupabaseAuthGuard)
@ApiBearerAuth()
export class ProfileController {
    private readonly logger = new Logger(ProfileController.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly telegramNotificationService: TelegramNotificationService,
    ) {}

    /**
     * GET /api/v1/profile
     * Get current user's profile (including telegram_chat_id)
     */
    @Get()
    @SkipCache()
    @Header(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
    )
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @Throttle({ default: { limit: 60, ttl: 60000 } })
    @ApiOperation({
        summary: 'Get user profile',
        description:
            "Retrieves the current authenticated user's profile including Telegram chat ID.",
    })
    @ApiOkResponse({
        description: 'Profile retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    async getProfile(@CurrentUserId() userId: string): Promise<{
        success: boolean;
        data: {
            telegram_chat_id?: string | null;
            dhan_client_id?: string;
        };
        timestamp: string;
    }> {
        try {
            if (!userId || typeof userId !== 'string') {
                throw new HttpException(
                    'Invalid user ID. Please authenticate again.',
                    HttpStatus.UNAUTHORIZED,
                );
            }

            const profileRaw = await this.supabaseService.getProfileRaw(userId);

            if (!profileRaw) {
                return {
                    success: true,
                    data: {
                        telegram_chat_id: null,
                        dhan_client_id: undefined,
                    },
                    timestamp: new Date().toISOString(),
                };
            }

            return {
                success: true,
                data: {
                    telegram_chat_id: profileRaw.telegram_chat_id || null,
                    dhan_client_id: profileRaw.dhan_client_id || undefined,
                },
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error fetching profile:', error);
            throw new HttpException(
                'Failed to fetch profile',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * PATCH /api/v1/profile
     * Update current user's profile (including telegram_chat_id)
     */
    @Patch()
    @Throttle({ default: { limit: 30, ttl: 60000 } })
    @ApiOperation({
        summary: 'Update user profile',
        description:
            "Updates the current authenticated user's profile including Telegram chat ID.",
    })
    @ApiOkResponse({
        description: 'Profile updated successfully',
        type: Object,
    })
    @ApiResponse({
        status: 400,
        description: 'Invalid input data',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    async updateProfile(
        @CurrentUserId() userId: string,
        @Body()
        updateData: {
            telegram_chat_id?: string | null;
        },
    ): Promise<{
        success: boolean;
        data: {
            telegram_chat_id?: string | null;
        };
        message: string;
        timestamp: string;
    }> {
        try {
            if (!userId || typeof userId !== 'string') {
                throw new HttpException(
                    'Invalid user ID. Please authenticate again.',
                    HttpStatus.UNAUTHORIZED,
                );
            }

            if (!updateData || Object.keys(updateData).length === 0) {
                throw new HttpException(
                    'No update data provided',
                    HttpStatus.BAD_REQUEST,
                );
            }

            const profileData: { telegram_chat_id?: string | null } = {};
            if (updateData.telegram_chat_id !== undefined) {
                profileData.telegram_chat_id =
                    updateData.telegram_chat_id === null ||
                    updateData.telegram_chat_id === ''
                        ? null
                        : updateData.telegram_chat_id;
            }

            const updatedProfile = await this.supabaseService.updateProfile(
                userId,
                profileData,
            );

            if (!updatedProfile) {
                throw new HttpException(
                    'Failed to update profile',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            return {
                success: true,
                data: {
                    telegram_chat_id: updatedProfile.telegram_chat_id || null,
                },
                message: 'Profile updated successfully',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error updating profile:', error);
            throw new HttpException(
                'Failed to update profile',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * GET /api/v1/profile/dhan-credentials
     * Get current user's DhanHQ credentials
     */
    @Get('dhan-credentials')
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @ApiOperation({
        summary: 'Get DhanHQ credentials',
        description:
            "Retrieves the current authenticated user's DhanHQ access token and client ID from their profile.",
    })
    @ApiOkResponse({
        description: 'DhanHQ credentials retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async getDhanCredentials(
        @CurrentUserId() userId: string,
    ): Promise<DhanCredentialsResponseDto> {
        try {
            // Validate userId
            if (!userId || typeof userId !== 'string') {
                this.logger.error(
                    `Invalid userId provided: ${userId} (type: ${typeof userId})`,
                );
                throw new HttpException(
                    'Invalid user ID. Please authenticate again.',
                    HttpStatus.UNAUTHORIZED,
                );
            }

            this.logger.log(
                `Fetching DhanHQ credentials for user: ${userId} (type: ${typeof userId}, length: ${userId.length})`,
            );

            // Use getProfileRaw to bypass RLS with service role client
            // This ensures we can fetch the profile even if RLS policies are restrictive
            const profileRaw = await this.supabaseService.getProfileRaw(userId);

            if (!profileRaw) {
                this.logger.log(
                    `No profile found in database for user: ${userId}`,
                );
                return {
                    success: true,
                    data: {
                        dhan_access_token: undefined,
                        dhan_client_id: undefined,
                        dhan_token_validity: undefined,
                    },
                    message: 'No profile found. Credentials not set.',
                    timestamp: new Date().toISOString(),
                };
            }

            // Return encrypted token without decryption
            // This keeps the token secure and encrypted in the response
            this.logger.debug(
                `Returning encrypted access token for user: ${userId}`,
            );

            return {
                success: true,
                data: {
                    dhan_access_token:
                        profileRaw.dhan_access_token || undefined,
                    dhan_client_id: profileRaw.dhan_client_id || undefined,
                    dhan_token_validity:
                        profileRaw.dhan_token_validity || undefined,
                },
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }

            this.logger.error(
                'Error fetching DhanHQ credentials:',
                error instanceof Error ? error.message : String(error),
                error instanceof Error ? error.stack : undefined,
            );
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
    @Throttle({ default: { limit: 30, ttl: 60000 } }) // 30 requests per minute
    @ApiOperation({
        summary: 'Update DhanHQ credentials',
        description:
            "Updates the current authenticated user's DhanHQ access token and/or client ID in their profile. Client ID can only be set once (first time).",
    })
    @ApiOkResponse({
        description: 'DhanHQ credentials updated successfully',
        type: Object,
    })
    @ApiResponse({
        status: 400,
        description: 'Invalid input data or no credentials provided',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async updateDhanCredentials(
        @CurrentUserId() userId: string,
        @Body() updateData: UpdateDhanCredentialsDto,
    ): Promise<DhanCredentialsResponseDto> {
        try {
            // Validate userId
            if (!userId || typeof userId !== 'string') {
                this.logger.error(
                    `Invalid userId provided: ${userId} (type: ${typeof userId})`,
                );
                throw new HttpException(
                    'Invalid user ID. Please authenticate again.',
                    HttpStatus.UNAUTHORIZED,
                );
            }

            this.logger.log(
                `Updating DhanHQ credentials for user: ${userId} (type: ${typeof userId}, length: ${userId.length})`,
            );

            // Validate that at least one field is provided
            if (
                !updateData.dhan_access_token &&
                !updateData.dhan_client_id &&
                !updateData.dhan_token_validity
            ) {
                throw new HttpException(
                    'At least one credential field must be provided',
                    HttpStatus.BAD_REQUEST,
                );
            }

            // Get existing profile to check if client_id already exists
            const existingProfile =
                await this.supabaseService.getProfileRaw(userId);

            // If client_id already exists and user is trying to update it, ignore the update
            const updatePayload: UpdateDhanCredentialsDto = { ...updateData };
            if (
                existingProfile?.dhan_client_id &&
                updateData.dhan_client_id &&
                existingProfile.dhan_client_id !== updateData.dhan_client_id
            ) {
                this.logger.warn(
                    `Client ID already exists for user ${userId}. Update ignored (client ID is read-only after first save).`,
                );
                delete updatePayload.dhan_client_id;
            }

            // Check if there's anything to update after filtering
            if (
                !updatePayload.dhan_access_token &&
                !updatePayload.dhan_client_id &&
                !updatePayload.dhan_token_validity
            ) {
                // No changes to update, return existing profile
                // Use getProfileRaw and decrypt manually for consistency
                const profileRaw =
                    existingProfile ||
                    (await this.supabaseService.getProfileRaw(userId));

                if (!profileRaw) {
                    // Profile doesn't exist, but user tried to update with no valid fields
                    throw new HttpException(
                        'No profile found and no valid fields to create one',
                        HttpStatus.BAD_REQUEST,
                    );
                }

                // Decrypt access token if it exists
                let decryptedAccessToken: string | undefined = undefined;
                if (profileRaw.dhan_access_token) {
                    try {
                        decryptedAccessToken = await decrypt(
                            profileRaw.dhan_access_token,
                        );
                    } catch (decryptError) {
                        this.logger.warn(
                            `Failed to decrypt access token when returning existing profile: ${decryptError instanceof Error ? decryptError.message : String(decryptError)}`,
                        );
                    }
                }

                return {
                    success: true,
                    data: {
                        dhan_access_token: decryptedAccessToken,
                        dhan_client_id: profileRaw.dhan_client_id || undefined,
                        dhan_token_validity:
                            profileRaw.dhan_token_validity || undefined,
                    },
                    message: 'No changes to update',
                    timestamp: new Date().toISOString(),
                };
            }

            // Update profile
            this.logger.debug(
                `Calling updateProfile for user ${userId} with payload: ${JSON.stringify(
                    {
                        has_access_token: !!updatePayload.dhan_access_token,
                        has_client_id: !!updatePayload.dhan_client_id,
                        has_token_validity: !!updatePayload.dhan_token_validity,
                    },
                )}`,
            );

            let updatedProfile = await this.supabaseService.updateProfile(
                userId,
                updatePayload,
            );

            // If updateProfile returns null, try to fetch the profile manually
            // This handles cases where the update succeeded but getProfile failed due to RLS
            if (!updatedProfile) {
                this.logger.warn(
                    `updateProfile returned null for user ${userId}. Attempting to fetch profile manually...`,
                );

                // Try to fetch the raw profile to verify if the update actually succeeded
                const profileRaw =
                    await this.supabaseService.getProfileRaw(userId);

                if (profileRaw) {
                    // Update succeeded, but getProfile failed. Decrypt manually
                    this.logger.log(
                        `Profile update succeeded, but getProfile failed. Using getProfileRaw result for user ${userId}`,
                    );

                    let decryptedAccessToken: string | undefined = undefined;
                    if (profileRaw.dhan_access_token) {
                        try {
                            decryptedAccessToken = await decrypt(
                                profileRaw.dhan_access_token,
                            );
                        } catch (decryptError) {
                            this.logger.warn(
                                `Failed to decrypt access token after update: ${decryptError instanceof Error ? decryptError.message : String(decryptError)}`,
                            );
                        }
                    }

                    updatedProfile = {
                        id: profileRaw.id,
                        dhan_access_token: decryptedAccessToken,
                        dhan_client_id: profileRaw.dhan_client_id || undefined,
                        dhan_token_validity:
                            profileRaw.dhan_token_validity || undefined,
                        created_at: profileRaw.created_at,
                        updated_at: profileRaw.updated_at,
                    };
                } else {
                    // Profile doesn't exist, update might have failed
                    this.logger.error(
                        `updateProfile returned null and profile not found for user ${userId}. Update may have failed.`,
                    );
                    throw new HttpException(
                        'Failed to update profile. Profile not found after update attempt.',
                        HttpStatus.INTERNAL_SERVER_ERROR,
                    );
                }
            }

            if (!updatedProfile) {
                this.logger.error(
                    `updateProfile failed for user ${userId}. Could not recover profile.`,
                );
                throw new HttpException(
                    'Failed to update profile. Please check server logs for details.',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            // Send Telegram notification when token is updated
            if (updatePayload.dhan_access_token) {
                try {
                    await this.telegramNotificationService.sendTokenUpdatedNotification(
                        userId,
                    );
                    this.logger.log(
                        `Telegram notification sent for token update to user ${userId}`,
                    );
                } catch (telegramError: any) {
                    // Silent error handling - don't fail update if Telegram fails
                    this.logger.debug(
                        `Failed to send Telegram notification: ${telegramError.message}`,
                    );
                }
            }

            // Save notification to notifications table after successful token update
            try {
                const updatedFields: string[] = [];
                if (updatePayload.dhan_access_token) {
                    updatedFields.push('Access Token');
                }
                if (updatePayload.dhan_client_id) {
                    updatedFields.push('Client ID');
                }
                if (updatePayload.dhan_token_validity) {
                    updatedFields.push('Token Validity');
                }

                const notificationMessage =
                    updatedFields.length > 0
                        ? `DhanHQ credentials updated successfully. Updated fields: ${updatedFields.join(', ')}.`
                        : 'DhanHQ credentials updated successfully.';

                await this.supabaseService.createNotification(userId, {
                    message: notificationMessage,
                    type: 'success',
                    title: 'DhanHQ Token Updated',
                    metadata: {
                        source: 'profile_update',
                        action: 'token_update',
                        updated_fields: updatedFields,
                        timestamp: new Date().toISOString(),
                    },
                });

                this.logger.log(
                    `Notification saved to database for token update to user ${userId}`,
                );
            } catch (notificationError: any) {
                // Silent error handling - don't fail update if notification save fails
                this.logger.debug(
                    `Failed to save notification to database: ${notificationError.message}`,
                );
            }

            return {
                success: true,
                data: {
                    dhan_access_token: updatedProfile.dhan_access_token,
                    dhan_client_id: updatedProfile.dhan_client_id,
                    dhan_token_validity: updatedProfile.dhan_token_validity,
                },
                message: 'DhanHQ credentials updated successfully',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }

            this.logger.error('Error updating DhanHQ credentials:', {
                message: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined,
                userId: userId,
            });
            throw new HttpException(
                `Failed to update DhanHQ credentials: ${error instanceof Error ? error.message : 'Unknown error'}`,
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * GET /api/v1/profile/dhan-profile
     * Get DhanHQ profile data from DhanHQ API
     */
    @Get('dhan-profile')
    @SkipCache() // Disable caching for this endpoint to always fetch fresh data
    @Header(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
    )
    @Header('Pragma', 'no-cache')
    @Header('Expires', '0')
    @Throttle({ default: { limit: 60, ttl: 60000 } }) // 60 requests per minute
    @ApiOperation({
        summary: 'Get DhanHQ profile data',
        description:
            "Fetches profile data from DhanHQ API using the user's stored access token. This endpoint acts as a proxy to the DhanHQ API.",
    })
    @ApiOkResponse({
        description: 'DhanHQ profile data retrieved successfully',
        type: Object,
    })
    @ApiResponse({
        status: 400,
        description: 'DhanHQ access token not found in user profile',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Authentication required',
    })
    @ApiResponse({
        status: 502,
        description: 'DhanHQ API error',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal server error',
    })
    async getDhanProfile(
        @CurrentUserId() userId: string,
    ): Promise<DhanProfileResponseDto> {
        const startTime = Date.now();
        this.logger.log(
            `[dhan-profile] STEP 1: API called for user: ${userId} at ${new Date().toISOString()}`,
        );

        try {
            // STEP 2: Validate userId
            this.logger.log(`[dhan-profile] STEP 2: Validating userId...`);
            if (!userId || typeof userId !== 'string') {
                this.logger.error(
                    `[dhan-profile] STEP 2 FAILED: Invalid userId provided: ${userId} (type: ${typeof userId})`,
                );
                throw new HttpException(
                    'Invalid user ID. Please authenticate again.',
                    HttpStatus.UNAUTHORIZED,
                );
            }
            this.logger.log(
                `[dhan-profile] STEP 2 SUCCESS: userId validated (length: ${userId.length})`,
            );

            // STEP 3: Fetch profile from database
            this.logger.log(
                `[dhan-profile] STEP 3: Fetching profile from database...`,
            );
            const profileFetchStart = Date.now();
            const profileRaw = await this.supabaseService.getProfileRaw(userId);
            const profileFetchTime = Date.now() - profileFetchStart;
            this.logger.log(
                `[dhan-profile] STEP 3 COMPLETE: Profile fetch took ${profileFetchTime}ms. Profile exists: ${!!profileRaw}`,
            );

            if (!profileRaw) {
                this.logger.error(
                    `[dhan-profile] STEP 3 FAILED: No profile found in database for user ${userId}`,
                );
                throw new HttpException(
                    'DhanHQ access token not found. Please set your credentials in the profile settings.',
                    HttpStatus.BAD_REQUEST,
                );
            }

            if (!profileRaw.dhan_access_token) {
                this.logger.error(
                    `[dhan-profile] STEP 3 FAILED: Profile exists but dhan_access_token is missing for user ${userId}. Profile keys: ${Object.keys(profileRaw).join(', ')}`,
                );
                throw new HttpException(
                    'DhanHQ access token not found. Please set your credentials in the profile settings.',
                    HttpStatus.BAD_REQUEST,
                );
            }
            this.logger.log(
                `[dhan-profile] STEP 3 SUCCESS: Token found in profile (encrypted length: ${profileRaw.dhan_access_token?.length || 0})`,
            );

            // STEP 4: Decrypt the access token
            this.logger.log(
                `[dhan-profile] STEP 4: Decrypting access token...`,
            );
            const decryptStart = Date.now();
            let accessToken: string;
            try {
                accessToken = await decrypt(profileRaw.dhan_access_token);
                const decryptTime = Date.now() - decryptStart;
                this.logger.log(
                    `[dhan-profile] STEP 4 SUCCESS: Token decrypted in ${decryptTime}ms. Decrypted length: ${accessToken.length}`,
                );
            } catch (decryptError) {
                const decryptTime = Date.now() - decryptStart;
                this.logger.error(
                    `[dhan-profile] STEP 4 FAILED: Decryption failed after ${decryptTime}ms for user ${userId}:`,
                    decryptError instanceof Error
                        ? decryptError.message
                        : String(decryptError),
                );
                throw new HttpException(
                    'Failed to decrypt access token. Please update your credentials.',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            // STEP 5: Prepare DhanHQ API request
            this.logger.log(
                `[dhan-profile] STEP 5: Preparing DhanHQ API request...`,
            );
            const dhanConfig = config.dhan;
            const apiUrl = `${dhanConfig.baseUrl}/v2/profile`;
            this.logger.log(`[dhan-profile] STEP 5: API URL: ${apiUrl}`);

            // STEP 6: Call DhanHQ API
            this.logger.log(`[dhan-profile] STEP 6: Calling DhanHQ API...`);
            const apiCallStart = Date.now();
            const response = await fetch(apiUrl, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'access-token': accessToken,
                },
            });
            const apiCallTime = Date.now() - apiCallStart;
            this.logger.log(
                `[dhan-profile] STEP 6 COMPLETE: DhanHQ API responded in ${apiCallTime}ms. Status: ${response.status} ${response.statusText}`,
            );

            if (!response.ok) {
                const errorTextStart = Date.now();
                const errorText = await response.text();
                const errorTextTime = Date.now() - errorTextStart;
                this.logger.error(
                    `[dhan-profile] STEP 6 FAILED: DhanHQ API error (${response.status}) - Response read in ${errorTextTime}ms. Error: ${errorText.substring(0, 200)}`,
                );

                // Handle 401 errors (invalid/expired token) with structured response
                if (response.status === 401) {
                    try {
                        const errorData = JSON.parse(errorText);
                        // Check if it's the specific authentication error
                        if (
                            errorData.errorType === 'Invalid_Authentication' ||
                            errorData.errorCode === 'DH-901' ||
                            errorText.includes('invalid or expired')
                        ) {
                            // Send Telegram notification for expired token
                            try {
                                await this.telegramNotificationService.sendTokenExpiredNotification(
                                    userId,
                                );
                                this.logger.log(
                                    `[dhan-profile] Telegram notification sent for expired token to user ${userId}`,
                                );
                            } catch (telegramError: any) {
                                // Silent error handling - don't fail API call if Telegram fails
                                this.logger.debug(
                                    `[dhan-profile] Failed to send Telegram notification: ${telegramError.message}`,
                                );
                            }

                            return {
                                success: false,
                                data: {
                                    timeToExpiry: 'Expired',
                                    status: 'Inactive',
                                },
                                timestamp: new Date().toISOString(),
                            };
                        }
                    } catch (parseError) {
                        // If error text is not JSON, still handle 401 as expired token
                        if (
                            errorText.includes('invalid') ||
                            errorText.includes('expired')
                        ) {
                            // Send Telegram notification for expired token
                            try {
                                await this.telegramNotificationService.sendTokenExpiredNotification(
                                    userId,
                                );
                                this.logger.log(
                                    `[dhan-profile] Telegram notification sent for expired token to user ${userId}`,
                                );
                            } catch (telegramError: any) {
                                // Silent error handling - don't fail API call if Telegram fails
                                this.logger.debug(
                                    `[dhan-profile] Failed to send Telegram notification: ${telegramError.message}`,
                                );
                            }

                            return {
                                success: false,
                                data: {
                                    timeToExpiry: 'Expired',
                                    status: 'Inactive',
                                },
                                timestamp: new Date().toISOString(),
                            };
                        }
                    }
                }

                // For other errors, throw exception as before
                this.logger.error(
                    `[dhan-profile] STEP 6: Throwing exception for non-401 error`,
                );
                throw new HttpException(
                    `DhanHQ API error: ${response.status} - ${errorText}`,
                    HttpStatus.BAD_GATEWAY,
                );
            }

            // STEP 7: Parse response JSON
            this.logger.log(
                `[dhan-profile] STEP 7: Parsing DhanHQ API response JSON...`,
            );
            const parseStart = Date.now();
            const data = await response.json();
            const parseTime = Date.now() - parseStart;
            this.logger.log(
                `[dhan-profile] STEP 7 SUCCESS: JSON parsed in ${parseTime}ms. Data keys: ${Object.keys(data || {}).join(', ')}`,
            );

            // STEP 8: Prepare response data
            this.logger.log(
                `[dhan-profile] STEP 8: Preparing response data...`,
            );
            const prepareStart = Date.now();
            // Add status field to indicate token is active when response is successful
            // Ensure status is explicitly set to 'Active' for valid token responses
            // Ensure data is an object before spreading
            const responseData: any =
                typeof data === 'object' && data !== null ? { ...data } : {};

            // Explicitly set status to 'Active' after spreading to ensure it's always present
            responseData.status = 'Active';

            // Check if timeToExpiry is "Expired" and send notification
            if (responseData.timeToExpiry === 'Expired') {
                try {
                    await this.telegramNotificationService.sendTokenExpiredNotification(
                        userId,
                    );
                    this.logger.log(
                        `[dhan-profile] Telegram notification sent for expired token (from response) to user ${userId}`,
                    );
                } catch (telegramError: any) {
                    // Silent error handling - don't fail API call if Telegram fails
                    this.logger.debug(
                        `[dhan-profile] Failed to send Telegram notification: ${telegramError.message}`,
                    );
                }
            }

            const prepareTime = Date.now() - prepareStart;
            this.logger.log(
                `[dhan-profile] STEP 8 SUCCESS: Response prepared in ${prepareTime}ms. Status: ${responseData.status}, Keys: ${Object.keys(responseData).join(', ')}`,
            );

            // STEP 9: Return success response
            const totalTime = Date.now() - startTime;
            this.logger.log(
                `[dhan-profile] STEP 9: Returning success response. Total API time: ${totalTime}ms`,
            );

            return {
                success: true,
                data: responseData,
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            const totalTime = Date.now() - startTime;
            this.logger.error(
                `[dhan-profile] ERROR: Exception caught after ${totalTime}ms`,
            );

            if (error instanceof HttpException) {
                this.logger.error(
                    `[dhan-profile] ERROR: HttpException - ${error.message}, Status: ${error.getStatus()}`,
                );
                throw error;
            }

            this.logger.error(
                `[dhan-profile] ERROR: Unexpected error after ${totalTime}ms:`,
                error instanceof Error ? error.message : String(error),
                error instanceof Error ? error.stack : undefined,
            );
            throw new HttpException(
                'Failed to fetch DhanHQ profile',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
