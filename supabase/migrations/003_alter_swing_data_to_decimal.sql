-- ============================================
-- Alter s1_sp_data and s2_sp_data to DECIMAL
-- ============================================

-- Alter s1_sp_data column from JSONB to DECIMAL
ALTER TABLE trade_orders 
ALTER COLUMN s1_sp_data TYPE DECIMAL(18, 4) USING 
    CASE 
        WHEN s1_sp_data IS NULL THEN NULL
        WHEN jsonb_typeof(s1_sp_data) = 'number' THEN (s1_sp_data::text)::numeric(18, 4)
        WHEN jsonb_typeof(s1_sp_data) = 'string' THEN (s1_sp_data::text)::numeric(18, 4)
        ELSE NULL
    END;

-- Alter s2_sp_data column from JSONB to DECIMAL
ALTER TABLE trade_orders 
ALTER COLUMN s2_sp_data TYPE DECIMAL(18, 4) USING 
    CASE 
        WHEN s2_sp_data IS NULL THEN NULL
        WHEN jsonb_typeof(s2_sp_data) = 'number' THEN (s2_sp_data::text)::numeric(18, 4)
        WHEN jsonb_typeof(s2_sp_data) = 'string' THEN (s2_sp_data::text)::numeric(18, 4)
        ELSE NULL
    END;

-- Update comments
COMMENT ON COLUMN trade_orders.s1_sp_data IS 'S1 stop loss/profit data (DECIMAL)';
COMMENT ON COLUMN trade_orders.s2_sp_data IS 'S2 stop loss/profit data (DECIMAL)';

