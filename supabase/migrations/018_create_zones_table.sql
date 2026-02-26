-- Migration 018: Create zones table
-- Purpose: Store price reversals (High/Low zones) identified from intraday candles

-- Drop if exists to ensure a clean slate (in case of failed previous attempts)
DROP TABLE IF EXISTS zones CASCADE;

CREATE TABLE zones (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trading_session_id UUID NOT NULL REFERENCES trading_sessions(id) ON DELETE CASCADE,
    symbol_id VARCHAR(50) NOT NULL,
    zone_group_id UUID NOT NULL,
    timeframe VARCHAR(10) NOT NULL,

    
    zone_type VARCHAR(20) NOT NULL CHECK (zone_type IN ('HIGH', 'LOW')),
    high NUMERIC,
    low NUMERIC,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BROKEN', 'EXPIRED')),
    breakout_time TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for faster lookups by trading_session_id
CREATE INDEX IF NOT EXISTS idx_zones_trading_session_id ON zones(trading_session_id);
CREATE INDEX IF NOT EXISTS idx_zones_group_id ON zones(zone_group_id);

-- Index for searching by symbol and status
CREATE INDEX IF NOT EXISTS idx_zones_symbol_status ON zones(symbol_id, status);

-- Enable RLS
ALTER TABLE zones ENABLE ROW LEVEL SECURITY;

-- Allow all operations for now to match other tables
CREATE POLICY "Allow all operations on zones" 
ON zones 
FOR ALL 
USING (true) 
WITH CHECK (true);
