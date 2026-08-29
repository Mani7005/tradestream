import React, { useState, useCallback, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "./lib/authContext.jsx";
import Login from "./pages/Login.jsx";
import SplashPage from "./pages/SplashPage.jsx";
import Home, { SECTIONS } from "./pages/Home.jsx";

/* ── Redirect authenticated users away from splash/login ── */
function PublicRoute({ children }) {
  const { token } = useAuth();
  if (token) return <Navigate to="/dashboard" replace />;
  return children;
}

/* ── Require auth ── */
function Protected({ children }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/" replace />;
  return children;
}

/* ── Authenticated app shell with navbar ── */
function Shell({ children }) {
  const { user, logout } = useAuth();
  const navigate  = useNavigate();
  const location  = useLocation();
  const [scrolled, setScrolled]     = useState(false);
  const [menuOpen, setMenuOpen]     = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const id = location.hash?.replace("#", "");
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "auto", block: "start" });
    }, 50);
    return () => clearTimeout(t);
  }, [location.hash]);

  useEffect(() => {
    const elements = SECTIONS.map(s => document.getElementById(s.id)).filter(Boolean);
    if (!elements.length) return;
    const observer = new IntersectionObserver(
      entries => entries.forEach(e => { if (e.isIntersecting) setActiveSection(e.target.id); }),
      { rootMargin: "-40% 0px -55% 0px", threshold: 0 }
    );
    elements.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);  // section IDs are static — no deps needed

  const scrollTo = useCallback(id => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setMenuOpen(false);
  }, []);

  const initial = (user?.email?.[0] || "?").toUpperCase();

  return (
    <div className="shell">
      <header className={`navbar${scrolled ? " scrolled" : ""}`}>
        <div className="navbar-left">
          <div className="navbar-logo" onClick={() => scrollTo(SECTIONS[0].id)}>
            <div className="navbar-logo-mark">TS</div>
            <span className="navbar-logo-text">Trade<em>Stream</em></span>
          </div>
          <nav className="navbar-nav">
            {SECTIONS.map(s => (
              <button
                key={s.id}
                type="button"
                className={`nav-item${activeSection === s.id ? " active" : ""}`}
                onClick={() => scrollTo(s.id)}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="navbar-right">
          <div className="navbar-user">
            <div className="navbar-user-avatar">{initial}</div>
            <span className="navbar-user-email">{user?.email}</span>
          </div>
          <button
            className="btn-logout"
            onClick={() => { logout(); navigate("/"); }}
          >
            Sign out
          </button>
          <button
            className={`navbar-burger${menuOpen ? " open" : ""}`}
            onClick={() => setMenuOpen(v => !v)}
            aria-label="Toggle menu"
          >
            <span /><span /><span />
          </button>
        </div>
      </header>

      {menuOpen && (
        <nav className="navbar-mobile-menu">
          {SECTIONS.map(s => (
            <button
              key={s.id}
              type="button"
              className={`nav-item${activeSection === s.id ? " active" : ""}`}
              onClick={() => scrollTo(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>
      )}

      <main className="main">{children}</main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Splash — shown to unauthenticated visitors */}
      <Route
        path="/"
        element={
          <PublicRoute>
            <SplashPage />
          </PublicRoute>
        }
      />

      {/* Login — shown to unauthenticated visitors */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />

      {/* Dashboard — requires auth */}
      <Route
        path="/dashboard"
        element={
          <Protected>
            <Shell>
              <Home />
            </Shell>
          </Protected>
        }
      />

      {/* Legacy hash-based section links */}
      <Route path="/trade"     element={<Navigate to="/dashboard#trade"     replace />} />
      <Route path="/orderbook" element={<Navigate to="/dashboard#orderbook" replace />} />
      <Route path="/portfolio" element={<Navigate to="/dashboard#portfolio" replace />} />
      <Route path="/history"   element={<Navigate to="/dashboard#history"   replace />} />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
