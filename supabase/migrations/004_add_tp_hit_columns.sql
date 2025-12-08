-- ============================================
-- Add TP hit tracking columns to trade_orders
-- ============================================

-- Add is_tp1_hit column
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS is_tp1_hit BOOLEAN DEFAULT false;

-- Add is_tp2_hit column (for future use with S2)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS is_tp2_hit BOOLEAN DEFAULT false;

-- Add tp1_hit_at timestamp (when TP1 was hit)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp1_hit_at TIMESTAMPTZ;

-- Add tp2_hit_at timestamp (when TP2 was hit)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp2_hit_at TIMESTAMPTZ;

-- Create index for active TP monitoring (orders with swings but not yet hit)
CREATE INDEX IF NOT EXISTS idx_trade_orders_active_tp 
ON trade_orders(s1_sp_data, is_tp1_hit) 
WHERE s1_sp_data IS NOT NULL AND is_tp1_hit = false;

-- Create index for S2 TP monitoring
CREATE INDEX IF NOT EXISTS idx_trade_orders_active_tp2 
ON trade_orders(s2_sp_data, is_tp2_hit, is_s2) 
WHERE s2_sp_data IS NOT NULL AND is_s2 = true AND is_tp2_hit = false;

-- Add comments
COMMENT ON COLUMN trade_orders.is_tp1_hit IS 'Boolean flag indicating if TP1 (S1 swing) has been hit';
COMMENT ON COLUMN trade_orders.is_tp2_hit IS 'Boolean flag indicating if TP2 (S2 swing) has been hit';
COMMENT ON COLUMN trade_orders.tp1_hit_at IS 'Timestamp when TP1 was hit';
COMMENT ON COLUMN trade_orders.tp2_hit_at IS 'Timestamp when TP2 was hit';





