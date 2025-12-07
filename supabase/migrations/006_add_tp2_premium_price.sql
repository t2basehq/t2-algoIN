-- ============================================
-- Add TP2 premium price and timestamp columns
-- ============================================

-- Add tp2_premium_price column (the order's own security price when TP2 was hit)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp2_premium_price DECIMAL(18, 4);

-- Add tp2_premium_price_hit_at timestamp (when the order's security price was recorded for TP2)
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS tp2_premium_price_hit_at TIMESTAMPTZ;

-- Create index for queries filtering by TP2 premium price
CREATE INDEX IF NOT EXISTS idx_trade_orders_tp2_premium_price 
ON trade_orders(tp2_premium_price) 
WHERE tp2_premium_price IS NOT NULL;

-- Add comments
COMMENT ON COLUMN trade_orders.tp2_premium_price IS 'Order security live price when TP2 was hit';
COMMENT ON COLUMN trade_orders.tp2_premium_price_hit_at IS 'Timestamp when order security price was recorded at TP2 hit';





