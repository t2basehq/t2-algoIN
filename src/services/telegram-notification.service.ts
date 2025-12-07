/**
 * Telegram Notification Service
 * Handles sending notifications to Telegram via bot API
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { config } from '../config/config.js';
import { SupabaseService } from './supabase.service.js';

interface TelegramMessage {
    chatId: string;
    message: string;
    parseMode?: 'HTML' | 'Markdown' | 'MarkdownV2';
}

@Injectable()
export class TelegramNotificationService implements OnModuleInit {
    private readonly logger = new Logger(TelegramNotificationService.name);
    private readonly TELEGRAM_API_URL = 'https://api.telegram.org/bot';

    async onModuleInit() {
        this.logger.log('TelegramNotificationService initialized');
    }

    /**
     * Get Telegram bot token from environment
     */
    private getBotToken(): string | null {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (!token) {
            this.logger.warn('TELEGRAM_BOT_TOKEN not found in environment variables');
            return null;
        }
        return token;
    }

    /**
     * Get user's Telegram chat ID from profile
     */
    private async getUserChatId(userId: string): Promise<string | null> {
        try {
            const profile = await this.supabaseService.getProfile(userId);
            if (!profile) {
                return null;
            }
            return profile.telegram_chat_id || null;
        } catch (error: any) {
            this.logger.error(
                `Failed to get Telegram chat ID for user ${userId}: ${error.message}`,
            );
            return null;
        }
    }

    /**
     * Send message to Telegram
     */
    private async sendTelegramMessage(
        chatId: string,
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        const botToken = this.getBotToken();
        if (!botToken) {
            this.logger.warn('Cannot send Telegram message: Bot token not configured');
            return false;
        }

        try {
            const url = `${this.TELEGRAM_API_URL}${botToken}/sendMessage`;
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: message,
                    parse_mode: parseMode,
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                this.logger.error(
                    `Failed to send Telegram message: ${response.status} - ${JSON.stringify(errorData)}`,
                );
                return false;
            }

            this.logger.debug(`Telegram message sent successfully to chat ${chatId}`);
            return true;
        } catch (error: any) {
            this.logger.error(
                `Error sending Telegram message: ${error.message}`,
                error.stack,
            );
            return false;
        }
    }

    /**
     * Send notification to a specific user
     */
    async sendNotification(
        userId: string,
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        try {
            const chatId = await this.getUserChatId(userId);
            if (!chatId) {
                this.logger.warn(
                    `Cannot send Telegram notification: Chat ID not found for user ${userId}`,
                );
                return false;
            }

            return await this.sendTelegramMessage(chatId, message, parseMode);
        } catch (error: any) {
            this.logger.error(
                `Error sending Telegram notification to user ${userId}: ${error.message}`,
            );
            return false;
        }
    }

    /**
     * Send notification to multiple users
     */
    async sendNotificationToMultiple(
        userIds: string[],
        message: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<{ success: number; failed: number }> {
        const results = await Promise.allSettled(
            userIds.map((userId) => this.sendNotification(userId, message, parseMode)),
        );

        const success = results.filter((r) => r.status === 'fulfilled' && r.value).length;
        const failed = results.length - success;

        return { success, failed };
    }

    /**
     * Send system connected notification
     */
    async sendSystemConnectedNotification(userId: string): Promise<boolean> {
        const message = 'SYSTEM_CONNECTED';
        return await this.sendNotification(userId, message);
    }

    /**
     * Send order event notification
     */
    async sendOrderEventNotification(
        userId: string,
        eventType: 'new' | 'status_change' | 'filled' | 'cancelled' | 'updated',
        orderData: {
            orderId: string;
            tradingSymbol?: string;
            orderStatus?: string;
            quantity?: number;
            filledQuantity?: number;
            averagePrice?: number;
        },
    ): Promise<boolean> {
        let message = '';

        switch (eventType) {
            case 'new':
                message = `🆕 <b>New Order</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.quantity) {
                    message += `Quantity: ${orderData.quantity}\n`;
                }
                break;

            case 'status_change':
                message = `🔄 <b>Order Status Changed</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.orderStatus) {
                    message += `Status: ${orderData.orderStatus}\n`;
                }
                break;

            case 'filled':
                message = `✅ <b>Order Filled</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.filledQuantity) {
                    message += `Filled Qty: ${orderData.filledQuantity}\n`;
                }
                if (orderData.averagePrice) {
                    message += `Avg Price: ₹${orderData.averagePrice}\n`;
                }
                break;

            case 'cancelled':
                message = `❌ <b>Order Cancelled</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                break;

            case 'updated':
                message = `📝 <b>Order Updated</b>\n`;
                message += `Order ID: ${orderData.orderId}\n`;
                if (orderData.tradingSymbol) {
                    message += `Symbol: ${orderData.tradingSymbol}\n`;
                }
                if (orderData.orderStatus) {
                    message += `Status: ${orderData.orderStatus}\n`;
                }
                break;
        }

        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return await this.sendNotification(userId, message, 'HTML');
    }

    /**
     * Send swing TP hit notification
     */
    async sendSwingTPHitNotification(
        userId: string,
        tpType: 'TP1' | 'TP2',
        orderData: {
            orderId: string;
            tradingSymbol?: string;
            swingValue: number;
            spotPrice: number;
            orderSecurityPrice?: number | null;
        },
    ): Promise<boolean> {
        const emoji = tpType === 'TP1' ? '🎯' : '🎯🎯';
        let message = `${emoji} <b>${tpType} Hit!</b>\n\n`;
        message += `Order ID: ${orderData.orderId}\n`;
        if (orderData.tradingSymbol) {
            message += `Symbol: ${orderData.tradingSymbol}\n`;
        }
        message += `Swing Value: ₹${orderData.swingValue}\n`;
        message += `Spot Price: ₹${orderData.spotPrice}\n`;
        if (orderData.orderSecurityPrice !== null && orderData.orderSecurityPrice !== undefined) {
            message += `Order Security Price: ₹${orderData.orderSecurityPrice}\n`;
        }
        message += `\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

        return await this.sendNotification(userId, message, 'HTML');
    }

    /**
     * Send custom notification
     */
    async sendCustomNotification(
        userId: string,
        title: string,
        content: string,
        parseMode: 'HTML' | 'Markdown' | 'MarkdownV2' = 'HTML',
    ): Promise<boolean> {
        const message = `<b>${title}</b>\n\n${content}\n\nTime: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;
        return await this.sendNotification(userId, message, parseMode);
    }

    constructor(private readonly supabaseService: SupabaseService) {}
}

