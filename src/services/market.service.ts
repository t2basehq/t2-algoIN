/**
 * Market Service - Business logic for market operations
 */

import { Injectable, Optional, Inject } from '@nestjs/common';
import { config } from '../config/config.js';
import { SupabaseService } from './supabase.service.js';

@Injectable()
export class MarketService {
  private marketConfig = config.market;
  private lastLoggedStatus: boolean | null = null;

  constructor(
    @Optional() @Inject(SupabaseService)
    private readonly supabaseService?: SupabaseService,
  ) {}

  /**
   * Get current market status
   */
  getMarketStatus() {
    const now = new Date();
    const istTime = this.getISTTime(now);
    const isOpen = this.isMarketOpen(istTime);

    const status = {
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

    // Log to database if status changed (market opened/closed)
    if (this.lastLoggedStatus !== null && this.lastLoggedStatus !== isOpen) {
      this.logMarketStatusToDatabase(status);
    }
    this.lastLoggedStatus = isOpen;

    return status;
  }

  /**
   * Log market status to Supabase database
   */
  private async logMarketStatusToDatabase(status: ReturnType<typeof this.getMarketStatus>) {
    if (!this.supabaseService || !this.supabaseService.isDatabaseConnected()) {
      return;
    }

    try {
      await this.supabaseService.logMarketStatus({
        exchange: status.exchange,
        is_open: status.isOpen,
        current_time: status.currentTime,
        ist_time: status.istTime,
        market_open_time: status.marketOpen,
        market_close_time: status.marketClose,
      });

      // Also log as system event
      await this.supabaseService.logSystemEvent({
        event_type: status.isOpen ? 'market_open' : 'market_close',
        message: `Market ${status.isOpen ? 'opened' : 'closed'} at ${status.istTime}`,
        metadata: {
          exchange: status.exchange,
          ist_time: status.istTime,
        },
      });
    } catch (error) {
      // Silently fail - don't break the API if database logging fails
      console.error('Failed to log market status to database:', error);
    }
  }

  /**
   * Get IST time from UTC
   */
  getISTTime(date: Date = new Date()): Date {
    return new Date(
      date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    );
  }

  /**
   * Check if market is currently open
   */
  isMarketOpen(date: Date): boolean {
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
  parseTime(timeStr: string): number {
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

