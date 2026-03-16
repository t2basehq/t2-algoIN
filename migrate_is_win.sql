ALTER TABLE trades
ADD COLUMN is_win BOOLEAN;
CREATE INDEX idx_trades_is_win ON trades(is_win);
