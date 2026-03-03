-- Function to return aggregated active Option Contracts grouped by symbol and expiry
CREATE OR REPLACE FUNCTION get_active_expiries()
RETURNS TABLE (
  symbol text,
  expiry text,
  "ceCount" bigint,
  "peCount" bigint,
  total bigint,
  "lotSize" bigint,
  status text
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    underlying_symbol::text AS symbol,
    expiry_date::text AS expiry,
    COUNT(*) FILTER (WHERE option_type = 'CE')::bigint AS "ceCount",
    COUNT(*) FILTER (WHERE option_type = 'PE')::bigint AS "peCount",
    COUNT(*)::bigint AS total,
    MAX(lot_size)::bigint AS "lotSize",
    'ACTIVE'::text AS status
  FROM option_contracts
  WHERE is_active = true
  GROUP BY underlying_symbol, expiry_date
  ORDER BY expiry_date ASC;
END;
$$ LANGUAGE plpgsql;
