-- Migration 017: Add user_id to trading_sessions
-- Purpose: Direct link to user for easier token retrieval and RLS

-- 1. Add user_id column
ALTER TABLE trading_sessions 
ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- 2. Populate user_id from strategy_instances for existing data
UPDATE trading_sessions ts
SET user_id = si.user_id
FROM strategy_instances si
WHERE ts.strategy_instance_id = si.id
AND ts.user_id IS NULL;

-- 3. Update RLS policies (Delete old, add new specific one)
DROP POLICY IF EXISTS "Allow all operations on trading_sessions" ON trading_sessions;

CREATE POLICY "Users can manage their own sessions"
ON trading_sessions
FOR ALL
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
