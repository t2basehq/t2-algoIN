-- Migration 016: Update symbols table and create candles table
-- Purpose: Support historical data storage and retrieval

-- 1. Add instrument column to symbols table if it doesn't exist
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='symbols' AND column_name='instrument') THEN
        ALTER TABLE symbols ADD COLUMN instrument VARCHAR(50);
    END IF;
END $$;

-- 2. Create candles table
CREATE TABLE IF NOT EXISTS candles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    symbol_id VARCHAR(50) NOT NULL,
    interval VARCHAR(10) NOT NULL,
    open NUMERIC NOT NULL,
    high NUMERIC NOT NULL,
    low NUMERIC NOT NULL,
    close NUMERIC NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Unique constraint to prevent duplicate candles for the same symbol, interval, and timestamp
    UNIQUE(symbol_id, interval, timestamp)
);

-- Index for faster lookups by symbol_id and timestamp
CREATE INDEX IF NOT EXISTS idx_candles_symbol_id_timestamp ON candles(symbol_id, timestamp DESC);

-- Enable RLS
ALTER TABLE candles ENABLE ROW LEVEL SECURITY;

-- Allow all operations for now (following the pattern of other tables)
CREATE POLICY "Allow all operations on candles" 
ON candles 
FOR ALL 
USING (true) 
WITH CHECK (true);
