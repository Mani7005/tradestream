// Service-level tests for decimal-exact reservations and settlement. PostgreSQL is
// replaced by an in-memory fake that answers the service's statements and, like
// NUMERIC, compares parameters at full precision and stores money at scale 4, so a
// float such as 300.03000000000003 fails the same guards it would fail in the
// database. This does not prove the real SQL; see orderReservationService.db.test.js.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import * as svc from "../src/services/orderReservationService.js";

// ---- exact decimals for the fake (scale 20, far beyond any float noise) ----
const SCALE = 20n;
const ONE = 10n ** SCALE;

function exact(value) {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw new Error(`fake NUMERIC cannot parse ${value}`);
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > Number(SCALE)) throw new Error(`fake NUMERIC: too precise ${value}`);
  const n = BigInt(whole) * ONE + BigInt(fraction.padEnd(Number(SCALE), "0"));
  return sign ? -n : n;
}

// NUMERIC(18, 4) assignment: rounds half away from zero to four decimals.
function store4(n) {
  const step = 10n ** (SCALE - 4n);
  const abs = n < 0n ? -n : n;
  const rounded = ((abs + step / 2n) / step) * step;
  return n < 0n ? -rounded : rounded;
}

function show4(n) {
  const step = 10n ** (SCALE - 4n);
  const units = n / step;
  const abs = units < 0n ? -units : units;
  return `${units < 0n ? "-" : ""}${abs / 10000n}.${(abs % 10000n).toString().padStart(4, "0")}`;
}

// ---- fake database ----
let db;
let statements;

function reset() {
  db = { users: new Map(), positions: new Map(), orders: new Map(), trades: [], nextOrder: 1, nextTrade: 1 };
  statements = [];
}

const positionKey = (userId, symbol) => `${userId}:${symbol}`;

function orderRow(order) {
  return {
    ...order,
    price: order.price === null ? null : show4(order.price),
    stop_price: order.stop_price === null ? null : show4(order.stop_price),
    reserved_cash: show4(order.reserved_cash),
  };
}

function clone(state) {
  const copyMap = (map) => new Map([...map].map(([k, v]) => [k, { ...v }]));
  return {
    ...state,
    users: copyMap(state.users),
    positions: copyMap(state.positions),
    orders: copyMap(state.orders),
    trades: state.trades.map((t) => ({ ...t })),
  };
}

const result = (rows = []) => ({ rows, rowCount: rows.length });

function execute(sql, p = []) {
  const s = sql.replace(/\s+/g, " ").trim();
  statements.push({ sql: s, params: p });

  if (/^UPDATE users SET reserved_balance = reserved_balance \+ \$1/.test(s)) {
    const user = db.users.get(p[1]);
    if (!user || user.balance - user.reserved_balance < exact(p[0])) return result();
    user.reserved_balance = store4(user.reserved_balance + exact(p[0]));
    return result([{ id: user.id }]);
  }
  if (/^UPDATE portfolio_positions SET reserved_shares = reserved_shares \+ \$1/.test(s)) {
    const pos = db.positions.get(positionKey(p[1], p[2]));
    if (!pos || pos.shares - pos.reserved_shares < p[0]) return result();
    pos.reserved_shares += p[0];
    return result([{ user_id: pos.user_id }]);
  }
  if (/^INSERT INTO orders/.test(s)) {
    const order = {
      id: db.nextOrder++,
      user_id: p[0],
      symbol: p[1],
      side: p[2],
      order_type: p[3],
      price: p[4] === null ? null : store4(exact(p[4])),
      stop_price: p[5] === null ? null : store4(exact(p[5])),
      quantity: p[6],
      remaining_quantity: p[6],
      reserved_cash: store4(exact(p[7])),
      reserved_quantity: p[8],
      status: p[9],
    };
    db.orders.set(order.id, order);
    return result([orderRow(order)]);
  }
  if (/^SELECT \* FROM orders WHERE id = ANY/.test(s)) {
    return result(p[0].map((id) => db.orders.get(id)).filter(Boolean).sort((a, b) => a.id - b.id).map(orderRow));
  }
  if (/^SELECT \* FROM orders WHERE id = \$1 FOR UPDATE/.test(s)) {
    const order = db.orders.get(p[0]);
    return result(order ? [orderRow(order)] : []);
  }
  if (/^SELECT status, remaining_quantity FROM orders/.test(s)) {
    const order = db.orders.get(p[0]);
    return result(order ? [{ status: order.status, remaining_quantity: order.remaining_quantity }] : []);
  }
  if (/^SELECT \* FROM trades WHERE buyer_id/.test(s)) {
    return result(db.trades.filter((t) => t.buyer_id === p[0] && t.buy_order_id === p[1] && t.sell_order_id === p[2]));
  }
  if (/^SELECT id FROM users .* FOR UPDATE/.test(s) || /^SELECT user_id FROM portfolio_positions .* FOR UPDATE/.test(s)) {
    return result();
  }
  if (/^UPDATE users SET balance = balance - \$1, reserved_balance = reserved_balance - \$1/.test(s)) {
    const user = db.users.get(p[1]);
    const amount = exact(p[0]);
    if (!user || user.balance < amount || user.reserved_balance < amount) return result();
    user.balance = store4(user.balance - amount);
    user.reserved_balance = store4(user.reserved_balance - amount);
    return result([{ id: user.id }]);
  }
  if (/^UPDATE users SET balance = balance \+ \$1/.test(s)) {
    const user = db.users.get(p[1]);
    user.balance = store4(user.balance + exact(p[0]));
    return result([]);
  }
  if (/^SELECT shares, average_price FROM portfolio_positions/.test(s)) {
    const pos = db.positions.get(positionKey(p[0], p[1]));
    return result(pos ? [{ shares: pos.shares, average_price: show4(pos.average_price) }] : []);
  }
  if (/^INSERT INTO portfolio_positions/.test(s)) {
    db.positions.set(positionKey(p[0], p[1]), {
      user_id: p[0],
      symbol: p[1],
      shares: p[2],
      reserved_shares: 0,
      average_price: store4(exact(p[3])),
    });
    return result();
  }
  if (/^UPDATE portfolio_positions SET average_price = /.test(s)) {
    const pos = db.positions.get(positionKey(p[2], p[3]));
    const shares = pos.shares + p[1];
    pos.average_price = store4((BigInt(pos.shares) * pos.average_price + exact(p[0])) / BigInt(shares));
    pos.shares = shares;
    return result();
  }
  if (/^UPDATE portfolio_positions SET shares = shares - \$1/.test(s)) {
    const pos = db.positions.get(positionKey(p[1], p[2]));
    if (!pos || pos.shares < p[0] || pos.reserved_shares < p[0]) return result();
    pos.shares -= p[0];
    pos.reserved_shares -= p[0];
    return result([{ user_id: pos.user_id }]);
  }
  if (/^UPDATE orders SET remaining_quantity = \$1, status = \$2, reserved_cash = reserved_cash - \$3/.test(s)) {
    const order = db.orders.get(p[4]);
    order.remaining_quantity = p[0];
    order.status = p[1];
    order.reserved_cash = store4(order.reserved_cash - exact(p[2]));
    order.reserved_quantity -= p[3];
    return result([orderRow(order)]);
  }
  if (/^UPDATE orders SET status = \$1, remaining_quantity = \$2/.test(s)) {
    const order = db.orders.get(p[2]);
    order.status = p[0];
    order.remaining_quantity = p[1];
    return result();
  }
  if (/^UPDATE orders SET status = 'CANCELLED'/.test(s)) {
    db.orders.get(p[0]).status = "CANCELLED";
    return result();
  }
  if (/^UPDATE users SET reserved_balance = GREATEST\(0, reserved_balance - \$1\)/.test(s)) {
    const user = db.users.get(p[1]);
    const next = user.reserved_balance - exact(p[0]);
    user.reserved_balance = store4(next < 0n ? 0n : next);
    return result();
  }
  if (/^UPDATE portfolio_positions SET reserved_shares = GREATEST/.test(s)) {
    const pos = db.positions.get(positionKey(p[1], p[2]));
    pos.reserved_shares = Math.max(0, pos.reserved_shares - p[0]);
    return result();
  }
  if (/^UPDATE orders SET reserved_cash = 0, reserved_quantity = 0/.test(s)) {
    const order = db.orders.get(p[0]);
    order.reserved_cash = 0n;
    order.reserved_quantity = 0;
    return result();
  }
  if (/^INSERT INTO trades/.test(s)) {
    const trade = {
      id: db.nextTrade++,
      symbol: p[0],
      buy_order_id: p[1],
      sell_order_id: p[2],
      buyer_id: p[3],
      seller_id: p[4],
      price: show4(store4(exact(p[5]))),
      quantity: p[6],
      total_value: show4(store4(exact(p[7]))),
    };
    db.trades.push(trade);
    return result([trade]);
  }
  throw new Error(`fake database does not understand: ${s}`);
}

pool.connect = async () => {
  let saved = null;
  return {
    async query(sql, params) {
      if (sql === "BEGIN") saved = clone(db);
      else if (sql === "ROLLBACK") db = saved;
      else if (sql !== "COMMIT") return execute(sql, params);
      return result();
    },
    release() {},
  };
};
pool.query = async (sql, params) => execute(sql, params);

beforeEach(reset);

// ---- helpers ----
let userCount = 0;
function createUser(holdings = {}) {
  const id = ++userCount;
  db.users.set(id, { id, balance: exact("100000"), reserved_balance: 0n });
  for (const [symbol, shares] of Object.entries(holdings)) {
    db.positions.set(positionKey(id, symbol), { user_id: id, symbol, shares, reserved_shares: 0, average_price: 0n });
  }
  return id;
}

const limit = (userId, side, quantity, price) =>
  svc.createReservedOrder({ userId, symbol: "AAPL", side, orderType: "LIMIT", price, stopPrice: null, quantity });

const fill = (buy, sell, quantity, price) =>
  svc.settleReservedTrade({
    symbol: "AAPL",
    price,
    quantity,
    buyOrderId: buy.id,
    sellOrderId: sell.id,
    buyerId: buy.user_id,
    sellerId: sell.user_id,
  });

const account = (id) => {
  const user = db.users.get(id);
  return { balance: show4(user.balance), reserved: show4(user.reserved_balance) };
};
const order = (id) => {
  const o = db.orders.get(id);
  return { status: o.status, remaining: o.remaining_quantity, reservedCash: show4(o.reserved_cash), reservedQty: o.reserved_quantity };
};
const position = (id) => {
  const pos = db.positions.get(positionKey(id, "AAPL"));
  return { shares: pos.shares, reserved: pos.reserved_shares, average: show4(pos.average_price) };
};

// ---- tests ----
for (const [price, quantity, cost, buyerLeft, sellerAfter] of [
  [100.01, 3, "300.0300", "99699.9700", "100300.0300"],
  [0.1, 3, "0.3000", "99999.7000", "100000.3000"],
  [227.83, 7, "1594.8100", "98405.1900", "101594.8100"],
]) {
  test(`${price} x ${quantity}: reserves exactly ${cost} and settles a full fill`, async () => {
    const seller = createUser({ AAPL: quantity });
    const buyer = createUser();
    const sell = await limit(seller, "SELL", quantity, price);
    const buy = await limit(buyer, "BUY", quantity, price);

    // The reservation is sent to SQL as an exact decimal, not a float product.
    const reserve = statements.find((st) => st.sql.startsWith("UPDATE users SET reserved_balance = reserved_balance +"));
    assert.equal(reserve.params[0], cost);
    assert.equal(buy.reserved_cash, cost);
    assert.equal(account(buyer).reserved, cost);

    const trade = await fill(buy, sell, quantity, price);

    assert.equal(trade.total_value, cost);
    assert.equal(trade.duplicate, undefined);
    assert.deepEqual(order(buy.id), { status: "FILLED", remaining: 0, reservedCash: "0.0000", reservedQty: 0 });
    assert.deepEqual(order(sell.id), { status: "FILLED", remaining: 0, reservedCash: "0.0000", reservedQty: 0 });
    assert.deepEqual(account(buyer), { balance: buyerLeft, reserved: "0.0000" });
    assert.deepEqual(account(seller), { balance: sellerAfter, reserved: "0.0000" });
    assert.deepEqual(position(buyer), { shares: quantity, reserved: 0, average: `${price.toFixed(2)}00` });
    assert.deepEqual(position(seller), { shares: 0, reserved: 0, average: "0.0000" });

    // Every money parameter that reached SQL was an exact decimal string.
    for (const st of statements) {
      for (const value of st.params) {
        if (typeof value === "number") assert.ok(Number.isInteger(value), `float ${value} sent with: ${st.sql}`);
      }
    }
  });
}

test("partial fills at 227.83 keep exactly the remainder reserved", async () => {
  const sellerA = createUser({ AAPL: 3 });
  const sellerB = createUser({ AAPL: 4 });
  const buyer = createUser();
  const buy = await limit(buyer, "BUY", 7, 227.83); // reserves 1594.8100
  const sellA = await limit(sellerA, "SELL", 3, 227.83);
  const sellB = await limit(sellerB, "SELL", 4, 227.83);

  await fill(buy, sellA, 3, 227.83); // consumes 683.4900
  assert.deepEqual(order(buy.id), { status: "PARTIAL", remaining: 4, reservedCash: "911.3200", reservedQty: 0 });
  assert.deepEqual(account(buyer), { balance: "99316.5100", reserved: "911.3200" });
  assert.deepEqual(await svc.getOrderFillState(buy.id), { status: "PARTIAL", remainingQuantity: 4 });

  await fill(buy, sellB, 4, 227.83); // consumes 911.3200, exactly what is left
  assert.deepEqual(order(buy.id), { status: "FILLED", remaining: 0, reservedCash: "0.0000", reservedQty: 0 });
  assert.deepEqual(account(buyer), { balance: "98405.1900", reserved: "0.0000" });
  assert.deepEqual(position(buyer), { shares: 7, reserved: 0, average: "227.8300" });
});

test("partial fills at 100.01 and 0.10 average exactly and release on cancel", async () => {
  const sellerA = createUser({ AAPL: 1 });
  const sellerB = createUser({ AAPL: 1 });
  const buyer = createUser();
  const buy = await limit(buyer, "BUY", 3, 100.01); // reserves 300.0300
  const sellA = await limit(sellerA, "SELL", 1, 100.01);
  const sellB = await limit(sellerB, "SELL", 1, 0.1);

  await fill(buy, sellA, 1, 100.01);
  assert.deepEqual(order(buy.id), { status: "PARTIAL", remaining: 2, reservedCash: "200.0200", reservedQty: 0 });

  await fill(buy, sellB, 1, 0.1); // price improvement: 0.1000 consumed, 99.9100 stays reserved
  assert.deepEqual(order(buy.id), { status: "PARTIAL", remaining: 1, reservedCash: "199.9200", reservedQty: 0 });
  assert.deepEqual(account(buyer), { balance: "99899.8900", reserved: "199.9200" });
  assert.deepEqual(position(buyer), { shares: 2, reserved: 0, average: "50.0550" });

  await svc.cancelReservedOrder(buy.id);
  assert.deepEqual(order(buy.id), { status: "CANCELLED", remaining: 1, reservedCash: "0.0000", reservedQty: 0 });
  assert.deepEqual(account(buyer), { balance: "99899.8900", reserved: "0.0000" });
});

test("a filled order releases its unused price improvement exactly", async () => {
  const seller = createUser({ AAPL: 3 });
  const buyer = createUser();
  const buy = await limit(buyer, "BUY", 3, 227.83); // reserves 683.4900
  const sell = await limit(seller, "SELL", 3, 100.01);

  await fill(buy, sell, 3, 100.01); // costs 300.0300; 383.4600 released on FILLED
  assert.deepEqual(order(buy.id), { status: "FILLED", remaining: 0, reservedCash: "0.0000", reservedQty: 0 });
  assert.deepEqual(account(buyer), { balance: "99699.9700", reserved: "0.0000" });
});

test("a reservation one ten-thousandth short is refused, not rounded away", async () => {
  const seller = createUser({ AAPL: 3 });
  const buyer = createUser();
  const sell = await limit(seller, "SELL", 3, 100.01);
  const buy = await limit(buyer, "BUY", 3, 100.01);
  db.orders.get(buy.id).reserved_cash = exact("300.0299");

  await assert.rejects(fill(buy, sell, 3, 100.01), svc.ReservationError);
  assert.deepEqual(order(buy.id), { status: "OPEN", remaining: 3, reservedCash: "300.0299", reservedQty: 0 });
  assert.deepEqual(order(sell.id), { status: "OPEN", remaining: 3, reservedCash: "0.0000", reservedQty: 3 });
  assert.deepEqual(account(buyer), { balance: "100000.0000", reserved: "300.0300" });
  assert.equal(db.trades.length, 0);
});

test("a buyer whose available balance is short by 0.0001 cannot reserve", async () => {
  const buyer = createUser();
  db.users.get(buyer).balance = exact("300.0299");
  await assert.rejects(limit(buyer, "BUY", 3, 100.01), svc.ReservationError);
  db.users.get(buyer).balance = exact("300.0300");
  const buy = await limit(buyer, "BUY", 3, 100.01);
  assert.equal(buy.reserved_cash, "300.0300");
});

test("trade prices with more precision than the schema are refused, not rounded", async () => {
  const seller = createUser({ AAPL: 3 });
  const buyer = createUser();
  const sell = await limit(seller, "SELL", 3, 100.01);
  const buy = await limit(buyer, "BUY", 3, 100.01);

  for (const price of [100.00001, "100.01x", NaN, Infinity, 0, -1, null]) {
    await assert.rejects(fill(buy, sell, 3, price), svc.ReservationError, `price ${String(price)}`);
  }
  await assert.rejects(fill(buy, sell, 1.5, 100.01), svc.ReservationError);
  assert.equal(db.trades.length, 0);
  assert.equal(account(buyer).reserved, "300.0300");
});

test("the service refuses invalid order prices before reserving anything", async () => {
  const buyer = createUser();
  for (const price of ["abc", NaN, Infinity, 0, -5, 100.00001, {}]) {
    await assert.rejects(limit(buyer, "BUY", 3, price), svc.ReservationError, `price ${String(price)}`);
  }
  await assert.rejects(limit(buyer, "BUY", 2.5, 100.01), svc.ReservationError);
  assert.equal(db.orders.size, 0);
  assert.equal(account(buyer).reserved, "0.0000");
});
