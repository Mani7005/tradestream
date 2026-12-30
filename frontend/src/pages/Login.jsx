import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/authContext.jsx";

export default function Login() {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [slow, setSlow] = useState(false);

  const { login, signup, error, loading, clearError } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [loading]);

  function switchMode(next) {
    clearError();
    setMode(next);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (mode === "login") await login(email, password);
      else await signup(name, email, password);
      navigate("/dashboard");
    } catch {}
  }

  return (
    <div className="login-page">
      <div className="login-wrap">
        <Link to="/" className="login-logo" aria-label="Back to the front page">
          <div className="login-logo-mark">TS</div>
          <span className="login-logo-name">Trade<em>Stream</em></span>
        </Link>

        <div className="login-card">
          <div className="login-card-title">
            {mode === "login" ? "Sign in to your account" : "Create an account"}
          </div>
          <div className="login-card-sub">
            {mode === "login"
              ? "Enter your credentials to access the trading terminal."
              : "Start with $100,000 in simulated capital."}
          </div>

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className="field">
                <label htmlFor="login-name">Full Name</label>
                <input
                  id="login-name"
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Jane Doe"
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                minLength={mode === "signup" ? 6 : undefined}
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={mode === "signup" ? "At least 6 characters" : "••••••••"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
              />
            </div>

            <button className="login-btn" type="submit" disabled={loading}>
              {loading
                ? (mode === "login" ? "Signing in..." : "Creating account...")
                : (mode === "login" ? "Sign In" : "Create Account")}
            </button>

            {slow && <div className="login-slow">The free server is waking up. This can take up to a minute.</div>}
            {error && <div className="login-error" role="alert">{error}</div>}
          </form>
        </div>

        <div className="login-switch">
          {mode === "login" ? (
            <>
              Don't have an account?
              <button type="button" onClick={() => switchMode("signup")}>Create one</button>
            </>
          ) : (
            <>
              Already have an account?
              <button type="button" onClick={() => switchMode("login")}>Sign in</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
