import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { getSocket, onPrices, onReconnect } from "./socket.js";
import { applyPrice } from "./trading.js";

const RETRY_MS = 5_000;

/** Everything the terminal shows, loaded once and then kept current by the live connection. */
export function useTradingData() {
  const [quotes, setQuotes] = useState({});
  const [portfolio, setPortfolio] = useState(null);
  const [orders, setOrders] = useState([]);
  const [trades, setTrades] = useState([]);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(true);
  const [lastPriceAt, setLastPriceAt] = useState(0);

  const loadPortfolio = useCallback(async () => setPortfolio((await api.get("/portfolio")).data), []);
  const loadOrders = useCallback(async () => setOrders((await api.get("/orders")).data.orders), []);
  const loadTrades = useCallback(async () => setTrades((await api.get("/portfolio/trades")).data.trades), []);
  const loadQuotes = useCallback(async () => {
    const { data } = await api.get("/market/symbols");
    setQuotes(Object.fromEntries(data.symbols.map((quote) => [quote.symbol, quote])));
  }, []);

  useEffect(() => {
    let timer;
    let stopped = false;
    const warn = (err) => console.warn("Could not refresh the account", err);

    async function loadAll() {
      clearTimeout(timer);
      try {
        await Promise.all([loadQuotes(), loadPortfolio(), loadOrders(), loadTrades()]);
        if (!stopped) setFailed(false);
      } catch (err) {
        warn(err);
        if (stopped) return;
        setFailed(true);
        timer = setTimeout(loadAll, RETRY_MS);
      }
    }
    loadAll();

    const onOrder = () => Promise.all([loadOrders(), loadPortfolio()]).catch(warn);
    const onTrade = () => Promise.all([loadPortfolio(), loadTrades()]).catch(warn);
    const onConnect = () => setOnline(true);
    const onDisconnect = () => setOnline(false);

    const socket = getSocket();
    socket?.on("order:update", onOrder);
    socket?.on("portfolio:update", onTrade);
    socket?.on("connect", onConnect);
    socket?.on("disconnect", onDisconnect);
    const stopReconnect = onReconnect(loadAll);
    const stopPrices = onPrices((latest) => {
      setLastPriceAt(Date.now());
      setQuotes((all) => {
        const next = { ...all };
        for (const [symbol, price] of latest) next[symbol] = { ...next[symbol], symbol, price };
        return next;
      });
      setPortfolio((p) => [...latest].reduce((sum, [symbol, price]) => applyPrice(sum, symbol, price), p));
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      stopReconnect();
      stopPrices();
      socket?.off("order:update", onOrder);
      socket?.off("portfolio:update", onTrade);
      socket?.off("connect", onConnect);
      socket?.off("disconnect", onDisconnect);
    };
  }, [loadQuotes, loadPortfolio, loadOrders, loadTrades]);

  return { quotes, portfolio, orders, trades, failed, online, lastPriceAt, loadOrders };
}
