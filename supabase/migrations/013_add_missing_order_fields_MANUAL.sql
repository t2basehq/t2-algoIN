-- ============================================
-- MANUAL SQL QUERY - Add missing order fields from Dhan API
-- Run this in your Supabase SQL Editor or database client
-- ============================================

-- Core identification fields
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS exchange_order_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS dhan_client_id VARCHAR(255);

-- Order details
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS product_type VARCHAR(50),
ADD COLUMN IF NOT EXISTS validity VARCHAR(50),
ADD COLUMN IF NOT EXISTS variety VARCHAR(50),
ADD COLUMN IF NOT EXISTS exchange VARCHAR(50);

-- Quantity fields
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS disclosed_quantity DECIMAL(18, 4),
ADD COLUMN IF NOT EXISTS pending_quantity DECIMAL(18, 4),
ADD COLUMN IF NOT EXISTS cancelled_quantity DECIMAL(18, 4);

-- Price fields
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS trigger_price DECIMAL(18, 4);

-- Timestamp fields
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS order_date_time TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS order_entry_time TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS order_modify_time TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS order_cancel_time TIMESTAMPTZ;

-- Additional metadata
ALTER TABLE trade_orders
ADD COLUMN IF NOT EXISTS message TEXT,
ADD COLUMN IF NOT EXISTS after_market_order BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS amo_time VARCHAR(50),
ADD COLUMN IF NOT EXISTS bo_profit_value DECIMAL(18, 4),
ADD COLUMN IF NOT EXISTS bo_stop_loss_value DECIMAL(18, 4);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_trade_orders_exchange_order_id ON trade_orders(exchange_order_id);
CREATE INDEX IF NOT EXISTS idx_trade_orders_product_type ON trade_orders(product_type);
CREATE INDEX IF NOT EXISTS idx_trade_orders_order_entry_time ON trade_orders(order_entry_time DESC);
CREATE INDEX IF NOT EXISTS idx_trade_orders_order_status_entry_time ON trade_orders(order_status, order_entry_time DESC);

-- Add comments for documentation
COMMENT ON COLUMN trade_orders.exchange_order_id IS 'Exchange-assigned order ID from Dhan API';
COMMENT ON COLUMN trade_orders.correlation_id IS 'User/partner tracking ID for order correlation';
COMMENT ON COLUMN trade_orders.dhan_client_id IS 'Dhan client identifier';
COMMENT ON COLUMN trade_orders.product_type IS 'Product type: INTRADAY, MARGIN, CARRYFORWARD, etc.';
COMMENT ON COLUMN trade_orders.validity IS 'Order validity: DAY, IOC, etc.';
COMMENT ON COLUMN trade_orders.variety IS 'Order variety: REGULAR, AMO, etc.';
COMMENT ON COLUMN trade_orders.exchange IS 'Exchange name (NSE, BSE, etc.)';
COMMENT ON COLUMN trade_orders.disclosed_quantity IS 'Disclosed quantity visible to market';
COMMENT ON COLUMN trade_orders.pending_quantity IS 'Pending quantity not yet filled';
COMMENT ON COLUMN trade_orders.cancelled_quantity IS 'Cancelled quantity';
COMMENT ON COLUMN trade_orders.trigger_price IS 'Trigger price for stop-loss orders';
COMMENT ON COLUMN trade_orders.order_date_time IS 'Original order date and time from Dhan API';
COMMENT ON COLUMN trade_orders.order_entry_time IS 'Order entry timestamp from Dhan API';
COMMENT ON COLUMN trade_orders.order_modify_time IS 'Last modification timestamp from Dhan API';
COMMENT ON COLUMN trade_orders.order_cancel_time IS 'Order cancellation timestamp from Dhan API';
COMMENT ON COLUMN trade_orders.message IS 'Order message or remarks from Dhan API';
COMMENT ON COLUMN trade_orders.after_market_order IS 'Boolean flag indicating after-market order';
COMMENT ON COLUMN trade_orders.amo_time IS 'After-market order timing';
COMMENT ON COLUMN trade_orders.bo_profit_value IS 'Bracket order profit target value';
COMMENT ON COLUMN trade_orders.bo_stop_loss_value IS 'Bracket order stop-loss value';

