import React, { useState, useCallback } from "react";
import { Routes, Route, Navigate, NavLink } from "react-router-dom";
import { useAuth } from "./lib/authContext.jsx";
import Intro from "./components/Intro.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Trade from "./pages/Trade.jsx";
import OrderBookPage from "./pages/OrderBookPage.jsx";
import Portfolio from "./pages/Portfolio.jsx";
import TradeHistory from "./pages/TradeHistory.jsx";

function Protected({ children }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function Shell({ children }) {
  const { user, logout } = useAuth();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="sidebar-logo-text">Trade<em>Stream</em></div>
        </div>
        <nav className="sidebar-nav">
          <NavLink to="/" end className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>Dashboard</NavLink>
          <NavLink to="/trade" className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>Trade</NavLink>
          <NavLink to="/orderbook" className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>Order Book</NavLink>
          <NavLink to="/portfolio" className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>Portfolio</NavLink>
          <NavLink to="/history" className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>History</NavLink>
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user-email">{user?.email}</div>
          <button className="btn-logout" onClick={logout}>Sign out</button>
        </div>
      </aside>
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
