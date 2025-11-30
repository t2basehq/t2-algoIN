/**
 * Market Service - Business logic for market operations
 */

import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

class MarketService {
    constructor() {
        this.marketConfig = config.market;
    }

    /**
     * Get current market status
     */
    getMarketStatus() {
        const now = new Date();
        const istTime = this.getISTTime(now);
        const isOpen = this.isMarketOpen(istTime);

        return {
            exchange: this.marketConfig.exchange,
            timezone: this.marketConfig.timezone,
            marketOpen: this.marketConfig.marketOpen,
            marketClose: this.marketConfig.marketClose,
            isOpen,
            currentTime: istTime.toISOString(),
            istTime: istTime.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
            }),
        };
    }

    /**
     * Get IST time from UTC
     */
    getISTTime(date = new Date()) {
        return new Date(
            date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
        );
    }

    /**
     * Check if market is currently open
     */
    isMarketOpen(date) {
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const time = hours * 60 + minutes;
        const openTime = this.parseTime(this.marketConfig.marketOpen);
        const closeTime = this.parseTime(this.marketConfig.marketClose);
        return time >= openTime && time < closeTime;
    }

    /**
     * Parse time string (HH:MM) to minutes
     */
    parseTime(timeStr) {
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
    }

    /**
     * Get time until market open/close
     */
    getTimeUntilMarketChange() {
        const now = this.getISTTime();
        const isOpen = this.isMarketOpen(now);

        if (isOpen) {
            const closeTime = this.parseTime(this.marketConfig.marketClose);
            const currentTime = now.getHours() * 60 + now.getMinutes();
            const minutesUntilClose = closeTime - currentTime;
            return {
                action: 'close',
                minutes: minutesUntilClose,
            };
        } else {
            const openTime = this.parseTime(this.marketConfig.marketOpen);
            const currentTime = now.getHours() * 60 + now.getMinutes();
            let minutesUntilOpen = openTime - currentTime;

            // If market closed for the day, calculate for next day
            if (minutesUntilOpen < 0) {
                minutesUntilOpen = 24 * 60 + minutesUntilOpen;
            }

            return {
                action: 'open',
                minutes: minutesUntilOpen,
            };
        }
    }
}

export default new MarketService();

