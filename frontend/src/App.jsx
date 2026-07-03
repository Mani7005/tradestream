import React, { useState, useCallback, useEffect } from "react";
import { Routes, Route, Navigate, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "./lib/authContext.jsx";
import Intro from "./components/Intro.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Trade from "./pages/Trade.jsx";
import OrderBookPage from "./pages/OrderBookPage.jsx";
import Portfolio from "./pages/Portfolio.jsx";
import TradeHistory from "./pages/TradeHistory.jsx";

const LINKS = [
  { to: "/", end: true, label: "Dashboard" },
  { to: "/trade", label: "Trade" },
  { to: "/orderbook", label: "Order Book" },
  { to: "/portfolio", label: "Portfolio" },
  { to: "/history", label: "History" },
];

function Protected({ children }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function Shell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const initial = (user?.email?.[0] || "?").toUpperCase();

  const navItemClass = ({ isActive }) => `nav-item${isActive ? " active" : ""}`;

  return (
    <div className="shell">
      <header className={`navbar${scrolled ? " scrolled" : ""}`}>
        <div className="navbar-left">
          <div className="navbar-logo" onClick={() => navigate("/")}>
            Trade<em>Stream</em>
            <span className="navbar-logo-dot" />
          </div>
          <nav className="navbar-nav">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={navItemClass}>
                {l.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="navbar-right">
          <div className="navbar-user">
            <span className="navbar-user-avatar">{initial}</span>
            <span className="navbar-user-email">{user?.email}</span>
          </div>
          <button className="btn-logout" onClick={logout}>Sign out</button>
          <button
            className={`navbar-burger${menuOpen ? " open" : ""}`}
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            <span /><span /><span />
          </button>
        </div>
      </header>

      {menuOpen && (
        <nav className="navbar-mobile-menu">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={navItemClass}
              onClick={() => setMenuOpen(false)}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      )}

      <main className="main">{children}</main>
    </div>
  );
}

export default function App() {
  const [introDone, setIntroDone] = useState(false);
  const handleIntroComplete = useCallback(() => setIntroDone(true), []);

  return (
    <>
      {!introDone && <Intro onComplete={handleIntroComplete} />}
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Protected><Shell><Dashboard /></Shell></Protected>} />
        <Route path="/trade" element={<Protected><Shell><Trade /></Shell></Protected>} />
        <Route path="/orderbook" element={<Protected><Shell><OrderBookPage /></Shell></Protected>} />
        <Route path="/portfolio" element={<Protected><Shell><Portfolio /></Shell></Protected>} />
        <Route path="/history" element={<Protected><Shell><TradeHistory /></Shell></Protected>} />
      </Routes>
    </>
  );
}
