# TradeStream — Real-Time Stock Exchange Matching Engine

demo https://tradestream-chi.vercel.app/ 

DO CREATE A NEW ACCOUNT BY YOUR OWN MAIL ID

An event-driven stock trading simulator with a real-time limit order book, price-time priority matching engine, Kafka event pipeline, WebSocket market feed, portfolio service, and a React trading terminal.

The API and the matching engine currently run as one Node.js service. They exchange orders and live updates as messages, through Kafka when `KAFKA_BROKERS` is set (as in Docker Compose) and through an in-process queue otherwise. The hosted demo runs without Kafka and Redis.

## Architecture

```
React Dashboard (Vite)
        |
   REST + WebSocket
        |
  Express API Gateway  ---->  Kafka (orders topic)
        |                            |
  Postgres (orders,            Matching Engine (consumer)
  trades, users,                     |
  portfolios)            Order Book: Max-Heap (buys) / Min-Heap (sells)
        |                            |
      Redis  <----------------  Trades + Book Snapshots
        |                            |
        +------ Socket.IO broadcast (live prices, book, trades) ------+
```

## Why this is more than a CRUD app

- **Matching engine**: price-time priority matching with full support for partial fills, market orders, and stop-loss orders that convert to market orders once triggered.
- **Order book**: two binary heaps per symbol — a max-heap for buy orders (highest price wins) and a min-heap for sell orders (lowest price wins) — exactly how real exchanges prioritize orders.
- **Market maker**: a built-in trader keeps buy and sell offers in the book 0.1% either side of the market price, so orders can fill even when no other user is online. Its orders go through the same reservation, matching and settlement path as everyone else's. Turn it off with `MARKET_MAKER_ENABLED=false`.
- **Event-driven pipeline**: orders are published to a message queue and consumed asynchronously by the matching engine, which decouples order intake from execution. The engine sends its results back as messages too, and never touches a browser connection.
- **Real-time fan-out**: every trade and order book change is broadcast over WebSockets (Socket.IO) so all connected clients see updates instantly, no polling.
- **Candlestick aggregation**: real feed prices are saved as 5-minute candles in PostgreSQL (kept for 30 days) and grouped into longer ones when read. Yahoo Finance only fills gaps, such as when the server was asleep.
- **Rate limiting**: a token-bucket limiter protects the order placement endpoint from abuse.
- **Audit events**: order placements, cancellation requests and trades are published to their own topic. Nothing stores them yet; the permanent record is the `orders` and `trades` tables.

## Project layout

```
tradestream/
  docker-compose.yml       # Postgres, Redis, Kafka+Zookeeper, backend, frontend
  backend/
    sql/schema.sql         # Postgres schema
    src/
      matchingEngine/      # Heap + OrderBook + MatchingEngine (the core)
      kafka/                # producer/consumer wiring
      services/             # portfolio + market data services
      routes/                # REST API (auth, orders, portfolio, market)
      websocket.js
      index.js              # app entrypoint
      seed.js               # creates a demo user
  frontend/
    src/
      pages/                # front page, sign-in, trading terminal
      components/terminal/  # watchlist, chart, order form, order book, account
      lib/                  # api client, socket client, auth context
```

## Running it

First generate a login secret. The server refuses to start without one:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### With Docker (recommended)

Create a file named `.env` next to `docker-compose.yml` containing `JWT_SECRET=<the generated value>`, then:

```bash
docker compose up --build
```

This starts Zookeeper, Kafka, Postgres (auto-applies `schema.sql`), Redis, the backend on `:4000`, and the frontend on `:5173`.

Once containers are healthy, seed a demo user:

```bash
docker compose exec backend node src/seed.js
```

Then open http://localhost:5173 and log in with `demo@tradestream.io` / `password123`.

### Without Docker

You'll need local Postgres, Redis, and Kafka running, then:

```bash
cd backend
cp .env.example .env   # set JWT_SECRET, adjust connection strings if needed
npm install
npm run seed
npm run dev
```

```bash
cd frontend
npm install
npm run dev
```

## Core algorithm

- **Buy orders** rest in a **max-heap** keyed on price (ties broken by arrival order — FIFO), so the highest bidder is always matched first.
- **Sell orders** rest in a **min-heap** keyed on price (ties broken by arrival order), so the lowest asking price is always matched first.
- A trade executes whenever `bestBid.price >= bestAsk.price`. The execution price is the **resting** order's price (price-time priority).
- **Partial fills**: if order sizes don't match exactly, the larger order's remainder stays in the book at its original priority.
- **Market orders** take the best available opposite-side price immediately; if the book is empty they fall back to the last traded price.
- **Stop-loss orders** sit dormant until the last traded price crosses the trigger, at which point they convert into a market order.

## Resume entry

**TradeStream – Real-Time Stock Exchange Matching Engine | React, Node.js, PostgreSQL, Redis, Kafka, Socket.IO, Docker**

- Designed and implemented a stock exchange simulator featuring a price-time priority matching engine using max-heap and min-heap order books, with support for limit, market, and stop-loss orders and partial fills.
- Built an event-driven order pipeline with optional Kafka support, decoupling order intake from matching, with a real-time trading dashboard powered by WebSocket market data, live order book depth, and trade execution feeds.
- Developed RESTful APIs with JWT authentication, PostgreSQL persistence, optional Redis caching, rate limiting, and recovery of open orders after a restart.
- Containerized the full stack (Postgres, Redis, Kafka, backend, frontend) with Docker Compose for one-command local deployment.

## Notes / things to extend further

- The matching engine is a single consumer, which keeps matching deterministic. It still shares its order book with the API through memory, so the two cannot run as separate programs yet.
- Short selling isn't modeled — sellers must hold the position they're selling.
- Prices come from Finnhub when `FINNHUB_API_KEY` is set. Without it they are a simulated random walk, which is labelled as simulated and never saved as price history.
