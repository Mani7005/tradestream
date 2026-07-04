import React, { useState, useCallback, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "./lib/authContext.jsx";
import Intro from "./components/Intro.jsx";
import Login from "./pages/Login.jsx";
import Home, { SECTIONS } from "./pages/Home.jsx";

function Protected({ children }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function Shell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Land on the right section for legacy links like /trade -> /#trade.
  useEffect(() => {
    const id = location.hash?.replace("#", "");
    if (!id) return;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "auto", block: "start" });
    }, 50);
    return () => clearTimeout(t);
  }, [location.hash]);

  // Scroll-spy: highlight whichever section currently owns the middle
  // band of the viewport as the person scrolls through the experience.
  useEffect(() => {
    const elements = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        });
      },
      { rootMargin: "-40% 0px -55% 0px", threshold: 0 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [children]);

  const scrollToSection = useCallback((id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    setMenuOpen(false);
  }, []);

  const initial = (user?.email?.[0] || "?").toUpperCase();

  return (
    <div className="shell">
      <header className={`navbar${scrolled ? " scrolled" : ""}`}>
        <div className="navbar-left">
          <div
            className="navbar-logo"
            onClick={() => scrollToSection(SECTIONS[0].id)}
          >
            Trade<em>Stream</em>
            <span className="navbar-logo-dot" />
          </div>
          <nav className="navbar-nav">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`nav-item${activeSection === s.id ? " active" : ""}`}
                onClick={() => scrollToSection(s.id)}
              >
                {s.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="navbar-right">
          <div className="navbar-user">
            <span className="navbar-user-avatar">{initial}</span>
            <span className="navbar-user-email">{user?.email}</span>
          </div>
          <button className="btn-logout" onClick={() => { logout(); navigate("/login"); }}>Sign out</button>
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
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`nav-item${activeSection === s.id ? " active" : ""}`}
              onClick={() => scrollToSection(s.id)}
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
  const [introDone, setIntroDone] = useState(false);
  const handleIntroComplete = useCallback(() => setIntroDone(true), []);

  return (
    <>
      {!introDone && <Intro onComplete={handleIntroComplete} />}
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={
            <Protected>
              <Shell>
                <Home />
              </Shell>
            </Protected>
          }
        />
        {/* Legacy routes now map to anchors within the single scrolling
            experience, so old bookmarks / links keep working. */}
        <Route path="/trade" element={<Navigate to="/#trade" replace />} />
        <Route path="/orderbook" element={<Navigate to="/#orderbook" replace />} />
        <Route path="/portfolio" element={<Navigate to="/#portfolio" replace />} />
        <Route path="/history" element={<Navigate to="/#history" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
