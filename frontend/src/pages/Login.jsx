import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/authContext.jsx";

export default function Login() {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const { login, signup, error, loading } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (mode === "login") await login(email, password);
      else await signup(name, email, password);
      navigate("/");
    } catch {}
  }

  return (
    <div className="login-page">
      <div className="login-wrap">
        <div className="login-logo">
          <div className="login-logo-mark">TS</div>
          <span className="login-logo-name">Trade<em>StreamX</em></span>
        </div>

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
                <label>Full Name</label>
                <input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Jane Doe"
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="field">
              <label>Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
              />
            </div>

            <button className="login-btn" type="submit" disabled={loading}>
              {loading
                ? (mode === "login" ? "Signing in..." : "Creating account...")
                : (mode === "login" ? "Sign In" : "Create Account")}
            </button>

            {error && <div className="login-error">{error}</div>}
          </form>
        </div>

        <div className="login-switch">
          {mode === "login" ? (
            <>
              Don't have an account?
              <button type="button" onClick={() => setMode("signup")}>Create one</button>
            </>
          ) : (
            <>
              Already have an account?
              <button type="button" onClick={() => setMode("login")}>Sign in</button>
            </>
          )}
        </div>

        <div className="login-footer">
          Demo credentials: <strong>demo@tradestream.io</strong> · <strong>password123</strong>
        </div>
      </div>
    </div>
  );
}
