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

// Kept idempotent so existing Docker volumes receive the reservation columns too.
// New installations receive them from sql/schema.sql.
export async function ensureSchemaCompatibility() {
  await pool.query(`
    ALTER TABLE users ALTER COLUMN balance TYPE NUMERIC(18, 4);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS reserved_balance NUMERIC(18, 4) NOT NULL DEFAULT 0;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS reserved_cash NUMERIC(18, 4) NOT NULL DEFAULT 0;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS reserved_quantity INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE portfolio_positions ADD COLUMN IF NOT EXISTS reserved_shares INTEGER NOT NULL DEFAULT 0;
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
