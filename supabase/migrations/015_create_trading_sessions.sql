-- Migration 015: Create trading_sessions table
-- Purpose: Track trading sessions for specific strategies and symbols

CREATE TABLE IF NOT EXISTS trading_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    strategy_instance_id UUID NOT NULL REFERENCES strategy_instances(id) ON DELETE CASCADE,
    symbol_id VARCHAR(50) NOT NULL,
    trading_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(20) NOT NULL CHECK (status IN ('ACTIVE', 'CLOSED', 'PENDING', 'ERROR')),
    opening_balance NUMERIC NOT NULL,
    closing_balance NUMERIC,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for faster lookups by strategy_instance_id
CREATE INDEX IF NOT EXISTS idx_trading_sessions_strategy_instance_id ON trading_sessions(strategy_instance_id);

-- Index for filtering by status
CREATE INDEX IF NOT EXISTS idx_trading_sessions_status ON trading_sessions(status);

-- Enable RLS
ALTER TABLE trading_sessions ENABLE ROW LEVEL SECURITY;

-- Note: In a real scenario, we would add policies here based on user ownership.
-- Since the project allows all operations for now (as seen in migration 001), 
-- we follow that pattern for consistency.
CREATE POLICY "Allow all operations on trading_sessions" 
ON trading_sessions 
FOR ALL 
USING (true) 
WITH CHECK (true);
