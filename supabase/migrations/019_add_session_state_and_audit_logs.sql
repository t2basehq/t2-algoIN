-- Migration 019: Add state to trading_sessions and create audit_logs table
-- Purpose: Support Event-Driven State Machine Architecture

-- 1. Add state column to trading_sessions table
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trading_sessions' AND column_name='state') THEN
        ALTER TABLE trading_sessions ADD COLUMN state VARCHAR(30) NOT NULL DEFAULT 'INITIAL';
    END IF;
END $$;

-- 2. Create audit_logs table for event tracking
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trading_session_id UUID NOT NULL REFERENCES trading_sessions(id) ON DELETE CASCADE,
    zone_group_id UUID, -- Optional, only available after ZONE_FOUND
    option_contract_id UUID, -- Optional, only available after STRIKE_SELECTED
    level VARCHAR(20) NOT NULL CHECK (level IN ('INFO', 'WARN', 'ERROR', 'SUCCESS')),
    event_type VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    context JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying logs by session and time
CREATE INDEX IF NOT EXISTS idx_audit_logs_session_id ON audit_logs(trading_session_id, created_at DESC);

-- Enable RLS
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Allow all operations for now to match other tables
CREATE POLICY "Allow all operations on audit_logs" 
ON audit_logs 
FOR ALL 
USING (true) 
WITH CHECK (true);
