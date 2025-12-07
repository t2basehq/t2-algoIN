-- ============================================
-- Add TP1 premium price and timestamp columns
-- ============================================

-- Add tp1_premium_price column (the order's own security price when TP1 was hit)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp1_premium_price DECIMAL(18, 4);

-- Add tp1_premium_price_hit_at timestamp (when the order's security price was recorded)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp1_premium_price_hit_at TIMESTAMPTZ;

-- Create index for queries filtering by TP1 premium price
CREATE INDEX IF NOT EXISTS idx_trade_orders_tp1_premium_price 
ON trade_orders(tp1_premium_price) 
WHERE tp1_premium_price IS NOT NULL;

-- Add comments
COMMENT ON COLUMN trade_orders.tp1_premium_price IS 'Order security live price when TP1 was hit';
COMMENT ON COLUMN trade_orders.tp1_premium_price_hit_at IS 'Timestamp when order security price was recorded at TP1 hit';





