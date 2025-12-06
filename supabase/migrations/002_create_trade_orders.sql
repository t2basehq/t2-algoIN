-- ============================================
-- Create trade_orders table
-- ============================================

-- Drop table if exists (for development/testing)
-- DROP TABLE IF EXISTS trade_orders CASCADE;

-- Create trade_orders table
CREATE TABLE IF NOT EXISTS trade_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id VARCHAR(255) NOT NULL,
    transaction_type VARCHAR(50) NOT NULL,
    order_status VARCHAR(100) NOT NULL,
    exchange_segment VARCHAR(50),
    order_type VARCHAR(50),
    trading_symbol VARCHAR(255),
    securityid VARCHAR(255),
    quantity DECIMAL(18, 4),
    price DECIMAL(18, 4),
    filled_qty DECIMAL(18, 4),
    avg_trading_price DECIMAL(18, 4),
    s1_sp_data DECIMAL(18, 4),
    s2_sp_data DECIMAL(18, 4),
    is_s2 BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_trade_orders_order_id ON trade_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_trade_orders_transaction_type ON trade_orders(transaction_type);
CREATE INDEX IF NOT EXISTS idx_trade_orders_order_status ON trade_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_trade_orders_trading_symbol ON trade_orders(trading_symbol);
CREATE INDEX IF NOT EXISTS idx_trade_orders_created_at ON trade_orders(created_at DESC);

-- Create composite index for common query pattern (transaction_type + order_status)
CREATE INDEX IF NOT EXISTS idx_trade_orders_transaction_status ON trade_orders(transaction_type, order_status);

-- Add comments for documentation
COMMENT ON TABLE trade_orders IS 'Stores trading orders from the trading system';
COMMENT ON COLUMN trade_orders.id IS 'Primary key UUID';
COMMENT ON COLUMN trade_orders.order_id IS 'External order ID from trading platform';
COMMENT ON COLUMN trade_orders.transaction_type IS 'Transaction type: BUY or SELL';
COMMENT ON COLUMN trade_orders.order_status IS 'Current status of the order';
COMMENT ON COLUMN trade_orders.exchange_segment IS 'Exchange segment (e.g., NSE_EQ, BSE_EQ)';
COMMENT ON COLUMN trade_orders.order_type IS 'Type of order (MARKET, LIMIT, etc.)';
COMMENT ON COLUMN trade_orders.trading_symbol IS 'Trading symbol of the instrument';
COMMENT ON COLUMN trade_orders.securityid IS 'Security ID from exchange';
COMMENT ON COLUMN trade_orders.quantity IS 'Order quantity';
COMMENT ON COLUMN trade_orders.price IS 'Order price';
COMMENT ON COLUMN trade_orders.filled_qty IS 'Filled quantity';
COMMENT ON COLUMN trade_orders.avg_trading_price IS 'Average trading price';
COMMENT ON COLUMN trade_orders.s1_sp_data IS 'S1 stop loss/profit data (DECIMAL)';
COMMENT ON COLUMN trade_orders.s2_sp_data IS 'S2 stop loss/profit data (DECIMAL)';
COMMENT ON COLUMN trade_orders.is_s2 IS 'Boolean flag indicating if S2 order';
COMMENT ON COLUMN trade_orders.created_at IS 'Record creation timestamp';
COMMENT ON COLUMN trade_orders.updated_at IS 'Record last update timestamp';

-- Create function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_trade_orders_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update updated_at
CREATE TRIGGER trigger_update_trade_orders_updated_at
    BEFORE UPDATE ON trade_orders
    FOR EACH ROW
    EXECUTE FUNCTION update_trade_orders_updated_at();

-- Enable Row Level Security (RLS)
ALTER TABLE trade_orders ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Policy: Allow all operations for authenticated users (adjust based on your auth requirements)
-- For now, allowing all operations - you can restrict this based on user_id if needed
CREATE POLICY "Allow all operations on trade_orders"
    ON trade_orders
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- Alternative: If you want to restrict based on user_id (uncomment and modify if needed)
-- First, add user_id column:
-- ALTER TABLE trade_orders ADD COLUMN user_id UUID REFERENCES auth.users(id);
-- CREATE INDEX idx_trade_orders_user_id ON trade_orders(user_id);
-- 
-- Then create policy:
-- CREATE POLICY "Users can only access their own orders"
--     ON trade_orders
--     FOR ALL
--     USING (auth.uid() = user_id)
--     WITH CHECK (auth.uid() = user_id);

