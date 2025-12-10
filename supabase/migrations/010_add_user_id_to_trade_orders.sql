-- ============================================
-- Add user_id column to trade_orders table
-- ============================================

-- Add user_id column to track which user owns each order
ALTER TABLE trade_orders 
ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Create index on user_id for better query performance
CREATE INDEX IF NOT EXISTS idx_trade_orders_user_id ON trade_orders(user_id);

-- Create composite index for user_id + order_id (common query pattern)
CREATE INDEX IF NOT EXISTS idx_trade_orders_user_order ON trade_orders(user_id, order_id);

-- Add comment for documentation
COMMENT ON COLUMN trade_orders.user_id IS 'Reference to the user who owns this order';

-- Update RLS policy to allow users to access their own orders
-- Drop existing policy first
DROP POLICY IF EXISTS "Allow all operations on trade_orders" ON trade_orders;

-- Create new policy that allows all operations (for backend service)
-- Users can access their own orders via API with proper authentication
CREATE POLICY "Allow all operations on trade_orders"
    ON trade_orders
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- Optional: If you want to restrict access based on user_id (uncomment if needed)
-- CREATE POLICY "Users can only access their own orders"
--     ON trade_orders
--     FOR ALL
--     USING (auth.uid() = user_id)
--     WITH CHECK (auth.uid() = user_id);

