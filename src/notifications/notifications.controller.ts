/**
 * Notifications Controller
 * Handles notification operations
 */

import {
    Controller,
    Get,
    Post,
    Put,
    Delete,
    Body,
    Param,
    Query,
    UseGuards,
    HttpException,
    HttpStatus,
    Logger,
    Header,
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
import { HealthService } from '../services/health.service.js';
import { SkipCache } from '../common/decorators/cache.decorator.js';

interface CreateNotificationDto {
    message: string;
    type: 'info' | 'success' | 'warning' | 'error';
    title?: string;
    metadata?: Record<string, any>;
}

interface NotificationResponse {
    success: boolean;
    data?: any;
    message?: string;
    timestamp: string;
}

@ApiTags('Notifications')
@SkipCache()
@Controller('api/v1/notifications')
@UseGuards(SupabaseAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
    private readonly logger = new Logger(NotificationsController.name);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly healthService: HealthService,
    ) {}

    /**
     * POST /api/v1/notifications
     * Create a new notification
     */
    @Post()
    @ApiOperation({
        summary: 'Create a new notification',
        description: 'Creates a new notification for the authenticated user.',
    })
    @ApiResponse({
        status: 201,
        description: 'Notification created successfully',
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
    async createNotification(
        @CurrentUserId() userId: string,
        @Body() createNotificationDto: CreateNotificationDto,
    ): Promise<NotificationResponse> {
        try {
            this.logger.log(`Creating notification for user: ${userId}`);

            // Validate input
            if (!createNotificationDto.message || !createNotificationDto.type) {
                throw new HttpException(
                    'Message and type are required',
                    HttpStatus.BAD_REQUEST,
                );
            }

            const notification = await this.supabaseService.createNotification(
                userId,
                {
                    message: createNotificationDto.message,
                    type: createNotificationDto.type,
                    title: createNotificationDto.title,
                    metadata: createNotificationDto.metadata,
                },
            );

            if (!notification) {
                throw new HttpException(
                    'Failed to create notification',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            this.logger.log(
                `Successfully created notification ${notification.id} for user: ${userId}`,
            );

            // Update health service after successful notification creation
            this.healthService.updateNotificationSuccess();

            return {
                success: true,
                data: notification,
                message: 'Notification created successfully',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error creating notification:', error);
            throw new HttpException(
                'Failed to create notification',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * GET /api/v1/notifications
     * Get notifications for the authenticated user
     */
    @Get()
    @Header(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate',
    )
    @Header('Pragma', 'no-cache')
    @ApiOperation({
        summary: 'Get notifications',
        description: 'Retrieves notifications for the authenticated user.',
    })
    @ApiResponse({
        status: 200,
        description: 'Notifications retrieved successfully',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized - Invalid or missing authentication token',
    })
    async getNotifications(
        @CurrentUserId() userId: string,
        @Query('limit') limit?: string,
        @Query('offset') offset?: string,
        @Query('isRead') isRead?: string,
        @Query('type') type?: 'info' | 'success' | 'warning' | 'error',
    ): Promise<NotificationResponse> {
        try {
            this.logger.log(`Fetching notifications for user: ${userId}`);

            const notifications = await this.supabaseService.getNotifications(
                userId,
                {
                    limit: limit ? parseInt(limit, 10) : undefined,
                    offset: offset ? parseInt(offset, 10) : undefined,
                    isRead:
                        isRead === 'true'
                            ? true
                            : isRead === 'false'
                              ? false
                              : undefined,
                    type: type,
                },
            );

            // Update health service - successful read operation indicates notifications service is working
            this.healthService.updateNotificationSuccess();

            // Always return success, even if notifications array is empty
            // Empty array means no notifications found, not an error
            return {
                success: true,
                data: notifications || [],
                timestamp: new Date().toISOString(),
            };
        } catch (error: any) {
            const errorMessage =
                error?.message || error?.toString() || 'Unknown error';
            this.logger.error(
                `Error fetching notifications: ${errorMessage}`,
                error,
            );

            // Return empty array instead of throwing error to prevent 500
            // This allows the frontend to handle empty state gracefully
            return {
                success: true,
                data: [],
                message: 'Unable to fetch notifications at this time',
                timestamp: new Date().toISOString(),
            };
        }
    }

    /**
     * GET /api/v1/notifications/unread-count
     * Get unread notification count
     */
    @Get('unread-count')
    @ApiOperation({
        summary: 'Get unread notification count',
        description:
            'Returns the count of unread notifications for the authenticated user.',
    })
    @ApiResponse({
        status: 200,
        description: 'Unread count retrieved successfully',
    })
    async getUnreadCount(
        @CurrentUserId() userId: string,
    ): Promise<NotificationResponse> {
        try {
            const count =
                await this.supabaseService.getUnreadNotificationCount(userId);

            // Update health service - successful read operation indicates notifications service is working
            this.healthService.updateNotificationSuccess();

            return {
                success: true,
                data: { count },
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            this.logger.error('Error fetching unread count:', error);
            throw new HttpException(
                'Failed to fetch unread count',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * PUT /api/v1/notifications/:id/read
     * Mark a notification as read
     */
    @Put(':id/read')
    @ApiOperation({
        summary: 'Mark notification as read',
        description: 'Marks a specific notification as read.',
    })
    @ApiResponse({
        status: 200,
        description: 'Notification marked as read successfully',
    })
    @ApiResponse({
        status: 404,
        description: 'Notification not found',
    })
    async markAsRead(
        @CurrentUserId() userId: string,
        @Param('id') notificationId: string,
    ): Promise<NotificationResponse> {
        try {
            this.logger.log(
                `Marking notification ${notificationId} as read for user: ${userId}`,
            );

            const notification =
                await this.supabaseService.markNotificationAsRead(
                    notificationId,
                    userId,
                );

            if (!notification) {
                throw new HttpException(
                    'Notification not found or access denied',
                    HttpStatus.NOT_FOUND,
                );
            }

            // Update health service - successful operation indicates notifications service is working
            this.healthService.updateNotificationSuccess();

            return {
                success: true,
                data: notification,
                message: 'Notification marked as read',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error marking notification as read:', error);
            throw new HttpException(
                'Failed to mark notification as read',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * PUT /api/v1/notifications/read-all
     * Mark all notifications as read
     */
    @Put('read-all')
    @ApiOperation({
        summary: 'Mark all notifications as read',
        description:
            'Marks all notifications as read for the authenticated user.',
    })
    @ApiResponse({
        status: 200,
        description: 'All notifications marked as read successfully',
    })
    async markAllAsRead(
        @CurrentUserId() userId: string,
    ): Promise<NotificationResponse> {
        try {
            this.logger.log(
                `Marking all notifications as read for user: ${userId}`,
            );

            const success =
                await this.supabaseService.markAllNotificationsAsRead(userId);

            if (!success) {
                throw new HttpException(
                    'Failed to mark all notifications as read',
                    HttpStatus.INTERNAL_SERVER_ERROR,
                );
            }

            // Update health service - successful operation indicates notifications service is working
            this.healthService.updateNotificationSuccess();

            return {
                success: true,
                message: 'All notifications marked as read',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error(
                'Error marking all notifications as read:',
                error,
            );
            throw new HttpException(
                'Failed to mark all notifications as read',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }

    /**
     * DELETE /api/v1/notifications/:id
     * Delete a notification
     */
    @Delete(':id')
    @ApiOperation({
        summary: 'Delete notification',
        description: 'Deletes a specific notification.',
    })
    @ApiResponse({
        status: 200,
        description: 'Notification deleted successfully',
    })
    @ApiResponse({
        status: 404,
        description: 'Notification not found',
    })
    async deleteNotification(
        @CurrentUserId() userId: string,
        @Param('id') notificationId: string,
    ): Promise<NotificationResponse> {
        try {
            this.logger.log(
                `Deleting notification ${notificationId} for user: ${userId}`,
            );

            const success = await this.supabaseService.deleteNotification(
                notificationId,
                userId,
            );

            if (!success) {
                throw new HttpException(
                    'Notification not found or access denied',
                    HttpStatus.NOT_FOUND,
                );
            }

            return {
                success: true,
                message: 'Notification deleted successfully',
                timestamp: new Date().toISOString(),
            };
        } catch (error) {
            if (error instanceof HttpException) {
                throw error;
            }
            this.logger.error('Error deleting notification:', error);
            throw new HttpException(
                'Failed to delete notification',
                HttpStatus.INTERNAL_SERVER_ERROR,
            );
        }
    }
}
