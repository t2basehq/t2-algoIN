-- ============================================
-- Add is_tp2_fail column to trade_orders table
-- ============================================

-- Add is_tp2_fail column (default false)
-- This flag is set to true when entry price equals current security price during TP2 comparison
-- Used to stop TP2 comparison after system restart
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS is_tp2_fail BOOLEAN DEFAULT false;

-- Create index for queries filtering by is_tp2_fail
CREATE INDEX IF NOT EXISTS idx_trade_orders_is_tp2_fail 
ON trade_orders(is_tp2_fail) 
WHERE is_tp2_fail = true;

-- Add comment
COMMENT ON COLUMN trade_orders.is_tp2_fail IS 'Flag set to true when entry price equals current security price during TP2 comparison. Stops TP2 comparison.';

