import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/authContext.jsx";

export default function Login() {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("demo@tradestream.io");
  const [password, setPassword] = useState("password123");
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
    <div className="auth-wrap">
      <div className="auth-left">
        <div className="auth-logo">Trade<em>Stream</em></div>
        <div className="auth-tagline">
          A <strong>distributed trading engine</strong> with real-time order matching,
          price-time priority heaps, and WebSocket market feeds.
        </div>
      </div>

      <div className="auth-right">
        <div className="auth-form-wrap">
          <div className="auth-title">{mode === "login" ? "Welcome back" : "Create account"}</div>
          <div className="auth-subtitle">{mode === "login" ? "Sign in to your trading account" : "Set up a new trading account"}</div>

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className="field">
                <label>Full Name</label>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" required />
              </div>
            )}
            <div className="field">
              <label>Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required />
            </div>
            <div className="field">
              <label>Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
            </div>
            <button className="btn btn-primary" type="submit" disabled={loading}>
              {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
            {error && <div className="error-msg">{error}</div>}
          </form>

          <div className="auth-switch">
            {mode === "login"
              ? <>No account? <a onClick={() => setMode("signup")}>Sign up</a></>
              : <>Have an account? <a onClick={() => setMode("login")}>Sign in</a></>
            }
          </div>

          <div className="auth-hint">
            demo@tradestream.io<br />password123
          </div>
        </div>
      </div>
    </div>
  );
}
