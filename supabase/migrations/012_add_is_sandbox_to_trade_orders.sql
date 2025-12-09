-- ============================================
-- Add is_sandbox column to trade_orders table
-- ============================================

-- Add is_sandbox column to track if order was placed in sandbox mode
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS is_sandbox BOOLEAN DEFAULT true;

-- Create index on is_sandbox for better query performance
CREATE INDEX IF NOT EXISTS idx_trade_orders_is_sandbox ON trade_orders(is_sandbox);

-- Create composite index for user_id + is_sandbox (common query pattern)
CREATE INDEX IF NOT EXISTS idx_trade_orders_user_sandbox ON trade_orders(user_id, is_sandbox);

-- Add comment for documentation
COMMENT ON COLUMN trade_orders.is_sandbox IS 'Indicates if order was placed in sandbox mode (true) or live mode (false). Defaults to true (sandbox mode).';

-- Update existing orders to default to sandbox mode if not set
UPDATE trade_orders
SET is_sandbox = true
WHERE is_sandbox IS NULL;

