/**
 * Database Types for Supabase
 * These types represent the structure of tables in Supabase
 */

export interface MarketStatusHistory {
  id?: string;
  exchange: string;
  is_open: boolean;
  current_time: string;
  ist_time: string;
  market_open_time: string;
  market_close_time: string;
  created_at?: string;
}

export interface TradingLog {
  id?: string;
  symbol?: string;
  action: string; // 'buy', 'sell', 'hold', etc.
  quantity?: number;
  price?: number;
  status: string; // 'pending', 'executed', 'failed', 'cancelled'
  notes?: string;
  created_at?: string;
}

export interface SystemEvent {
  id?: string;
  event_type: string; // 'market_open', 'market_close', 'error', 'info', etc.
  message: string;
  metadata?: Record<string, any>;
  created_at?: string;
}

export interface OptionContract {
  id?: string;
  underlying_symbol_id: string;
  strike_price: number;
  option_type: 'CE' | 'PE';
  expiry_date: string;
  security_id?: string;
  exchange_token?: string;
  lot_size?: number;
  symbol_name?: string;
  display_name?: string;
  instrument?: string;
  underlying_symbol?: string;
  instrument_type?: string;
  expiry_flag?: string;
  is_active?: boolean;
  created_at?: string;
  last_refreshed_at?: string;
}

export interface UserSettings {
  id?: string;
  user_id?: string;
  setting_key: string;
  setting_value: string;
  created_at?: string;
  updated_at?: string;
}

export interface Profile {
  id: string; // UUID, references auth.users(id)
  dhan_access_token?: string;
  dhan_client_id?: string;
  dhan_token_validity?: string; // Format: "06/12/2025 13:09" (DD/MM/YYYY HH:mm)
  telegram_chat_id?: string; // Telegram chat ID for notifications
  created_at?: string;
  updated_at?: string;
}

export interface Notification {
  id?: string;
  user_id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  is_read?: boolean;
  read_at?: string;
  metadata?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface SymbolData {
  id: string;
  symbol: string;
  exchange: string;
  quantity: number | null;
  is_indices: boolean;
  slpercent: number | null;
  security_id: string | null;
  exchange_segment: string | null;
  instrument: string | null;
  automation_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface Candle {
  id?: string;
  symbol_id: string;
  interval: string;
  open: number;
  high: number;
  low: number;
  close: number;
  timestamp: string;
  created_at?: string;
}

export interface TradingSession {
  id: string;
  user_id: string; // references auth.users(id)
  strategy_instance_id: string;
  symbol_id: string;
  status: 'ACTIVE' | 'CLOSED';
  state?: string; // e.g. INITIAL, ZONE_FOUND, STRIKE_SELECTED, PREMIUM_FETCHED, SL_CALCULATED, WAITING_BREAKOUT, FAILED
  opening_balance: number;
  closing_balance: number | null;
  started_at: string;
  ended_at: string | null;
  search_zone_started_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Zone {
  id?: string;
  trading_session_id: string;
  symbol_id: string;
  zone_group_id: string; // NEW: Links High/Low pairs
  timeframe: string;
  zone_type: 'HIGH' | 'LOW';
  high: number | null;
  low: number | null;
  start_time: string;
  end_time: string;
  status: 'ACTIVE' | 'BROKEN' | 'EXPIRED';
  breakout_time?: string | null;
  created_at?: string;
}
