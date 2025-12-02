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
} from '../common/types/database.types.js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  private client: SupabaseClient;
  private isConnected = false;

  constructor() {
    const supabaseConfig = config.supabase;

    if (!supabaseConfig.url || !supabaseConfig.anonKey) {
      this.logger.warn(
        'Supabase credentials not configured. Database features will be disabled.',
      );
      return;
    }

    try {
      this.client = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
        auth: {
          persistSession: false,
        },
      });
      this.logger.log('Supabase client initialized');
    } catch (error) {
      this.logger.error('Failed to initialize Supabase client', error);
    }
  }

  async onModuleInit() {
    if (this.client) {
      await this.testConnection();
    }
  }

  /**
   * Test database connection
   */
  private async testConnection() {
    try {
      const { error } = await this.client.from('system_events').select('count').limit(1);
      if (error && error.code !== 'PGRST116') {
        // PGRST116 means table doesn't exist, which is okay for first setup
        this.logger.warn('Supabase connection test failed:', (error as any).message || String(error));
      } else {
        this.isConnected = true;
        this.logger.log('Supabase connection established');
      }
    } catch (error) {
      this.logger.warn('Supabase connection test error:', error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Get Supabase client instance
   */
  getClient(): SupabaseClient | null {
    return this.client || null;
  }

  /**
   * Check if database is connected
   */
  isDatabaseConnected(): boolean {
    return this.isConnected && !!this.client;
  }

  /**
   * Log market status to database
   */
  async logMarketStatus(status: Omit<MarketStatusHistory, 'id' | 'created_at'>) {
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
        this.logger.error('Failed to log market status:', (error as any).message || String(error));
        return null;
      }

      return data;
    } catch (error) {
      this.logger.error('Error logging market status:', error instanceof Error ? error.message : String(error));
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
        this.logger.error('Failed to get market status history:', (error as any).message || String(error));
        return [];
      }

      return data || [];
    } catch (error) {
      this.logger.error('Error getting market status history:', error instanceof Error ? error.message : String(error));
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
        this.logger.error('Failed to log trading activity:', (error as any).message || String(error));
        return null;
      }

      return data;
    } catch (error) {
      this.logger.error('Error logging trading activity:', error instanceof Error ? error.message : String(error));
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
        this.logger.error('Failed to get trading logs:', (error as any).message || String(error));
        return [];
      }

      return data || [];
    } catch (error) {
      this.logger.error('Error getting trading logs:', error instanceof Error ? error.message : String(error));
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
      const { data, error } = await this.client
        .from('system_events')
        .insert([event])
        .select()
        .single();

      if (error) {
        this.logger.error('Failed to log system event:', (error as any).message || String(error));
        return null;
      }

      return data;
    } catch (error) {
      this.logger.error('Error logging system event:', error instanceof Error ? error.message : String(error));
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
        this.logger.error('Failed to get system events:', (error as any).message || String(error));
        return [];
      }

      return data || [];
    } catch (error) {
      this.logger.error('Error getting system events:', error instanceof Error ? error.message : String(error));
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
        this.logger.error('Failed to get user setting:', (error as any).message || String(error));
        return null;
      }

      return data;
    } catch (error) {
      this.logger.error('Error getting user setting:', error instanceof Error ? error.message : String(error));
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
          .update({ setting_value: value, updated_at: new Date().toISOString() })
          .eq('id', existing.id)
          .select()
          .single();

        if (error) {
          this.logger.error('Failed to update user setting:', (error as any).message || String(error));
          return null;
        }

        return data;
      } else {
        // Insert new
        const { data, error } = await this.client
          .from('user_settings')
          .insert([{ user_id: userId, setting_key: key, setting_value: value }])
          .select()
          .single();

        if (error) {
          this.logger.error('Failed to create user setting:', (error as any).message || String(error));
          return null;
        }

        return data;
      }
    } catch (error) {
      this.logger.error('Error setting user setting:', error instanceof Error ? error.message : String(error));
      return null;
    }
  }
}

