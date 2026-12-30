import pg from "pg";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgres://tradestream:tradestream@localhost:5432/tradestream",
});

export async function query(text, params) {
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Databases made from an earlier sql/schema.sql get what was added to it since. Safe to run at
// every start. When you add a column to schema.sql, add it here too: a test compares the two.
export async function ensureSchemaCompatibility() {
  await pool.query(`
    ALTER TABLE users ALTER COLUMN balance TYPE NUMERIC(18, 4);
    ALTER TABLE users
        ADD COLUMN IF NOT EXISTS reserved_balance NUMERIC(18, 4) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
        ADD COLUMN IF NOT EXISTS country VARCHAR(100),
        ADD COLUMN IF NOT EXISTS timezone VARCHAR(50) DEFAULT 'UTC',
        ADD COLUMN IF NOT EXISTS total_deposits NUMERIC(18, 2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_withdrawals NUMERIC(18, 2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS profile_image_url TEXT,
        ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
    ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS reserved_cash NUMERIC(18, 4) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS reserved_quantity INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS filled_price NUMERIC(18, 4),
        ADD COLUMN IF NOT EXISTS filled_quantity INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS commission NUMERIC(18, 4) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS notes TEXT;
    ALTER TABLE portfolio_positions
        ADD COLUMN IF NOT EXISTS reserved_shares INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_cost NUMERIC(18, 4) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS current_value NUMERIC(18, 4) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS unrealized_pnl NUMERIC(18, 2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS realized_pnl NUMERIC(18, 2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS last_updated TIMESTAMPTZ DEFAULT now();
    ALTER TABLE trades
        ADD COLUMN IF NOT EXISTS commission_buyer NUMERIC(18, 4) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS commission_seller NUMERIC(18, 4) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_value NUMERIC(18, 4);
    UPDATE trades SET total_value = price * quantity WHERE total_value IS NULL;
    ALTER TABLE trades ALTER COLUMN total_value SET NOT NULL;
    ALTER TABLE audit_log
        ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS event_action VARCHAR(50),
        ADD COLUMN IF NOT EXISTS ip_address VARCHAR(45);
    CREATE INDEX IF NOT EXISTS idx_trades_buy_order ON trades(buy_order_id);
    CREATE INDEX IF NOT EXISTS idx_trades_sell_order ON trades(sell_order_id);
    CREATE TABLE IF NOT EXISTS price_candles (
        symbol VARCHAR(20) NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        open NUMERIC(18, 4) NOT NULL,
        high NUMERIC(18, 4) NOT NULL,
        low NUMERIC(18, 4) NOT NULL,
        close NUMERIC(18, 4) NOT NULL,
        PRIMARY KEY (symbol, started_at)
    );
  `);
}
