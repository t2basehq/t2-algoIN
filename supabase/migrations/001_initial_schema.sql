-- Initial Database Schema for Trade Automation
-- Run this migration in your Supabase SQL Editor

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Market Status History Table
-- Stores historical market status data
CREATE TABLE IF NOT EXISTS market_status_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    exchange VARCHAR(50) NOT NULL,
    is_open BOOLEAN NOT NULL,
    current_time TIMESTAMPTZ NOT NULL,
    ist_time VARCHAR(100) NOT NULL,
    market_open_time VARCHAR(10) NOT NULL,
    market_close_time VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index on created_at for faster queries
CREATE INDEX IF NOT EXISTS idx_market_status_history_created_at 
ON market_status_history(created_at DESC);

-- Create index on exchange
CREATE INDEX IF NOT EXISTS idx_market_status_history_exchange 
ON market_status_history(exchange);

-- Trading Logs Table
-- Stores trading activity and transactions
CREATE TABLE IF NOT EXISTS trading_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    symbol VARCHAR(50),
    action VARCHAR(50) NOT NULL, -- 'buy', 'sell', 'hold', etc.
    quantity DECIMAL(10, 2),
    price DECIMAL(10, 2),
    status VARCHAR(50) NOT NULL, -- 'pending', 'executed', 'failed', 'cancelled'
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index on created_at
CREATE INDEX IF NOT EXISTS idx_trading_logs_created_at 
ON trading_logs(created_at DESC);

-- Create index on symbol
CREATE INDEX IF NOT EXISTS idx_trading_logs_symbol 
ON trading_logs(symbol);

-- Create index on status
CREATE INDEX IF NOT EXISTS idx_trading_logs_status 
ON trading_logs(status);

-- System Events Table
-- Stores system events and logs
CREATE TABLE IF NOT EXISTS system_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_type VARCHAR(100) NOT NULL, -- 'market_open', 'market_close', 'error', 'info', etc.
    message TEXT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index on created_at
CREATE INDEX IF NOT EXISTS idx_system_events_created_at 
ON system_events(created_at DESC);

-- Create index on event_type
CREATE INDEX IF NOT EXISTS idx_system_events_event_type 
ON system_events(event_type);

-- User Settings Table
-- Stores user preferences and settings
CREATE TABLE IF NOT EXISTS user_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id VARCHAR(255),
    setting_key VARCHAR(100) NOT NULL,
    setting_value TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, setting_key)
);

-- Create index on user_id
CREATE INDEX IF NOT EXISTS idx_user_settings_user_id 
ON user_settings(user_id);

-- Create index on setting_key
CREATE INDEX IF NOT EXISTS idx_user_settings_setting_key 
ON user_settings(setting_key);

-- Enable Row Level Security (RLS) - Optional, adjust based on your needs
-- For now, we'll allow all operations. You can restrict this later based on authentication

-- Market Status History RLS
ALTER TABLE market_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all operations on market_status_history" 
ON market_status_history 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- Trading Logs RLS
ALTER TABLE trading_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all operations on trading_logs" 
ON trading_logs 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- System Events RLS
ALTER TABLE system_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all operations on system_events" 
ON system_events 
FOR ALL 
USING (true) 
WITH CHECK (true);

-- User Settings RLS
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all operations on user_settings" 
ON user_settings 
FOR ALL 
USING (true) 
WITH CHECK (true);

