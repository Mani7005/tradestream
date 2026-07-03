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
    <div className="login-page">
      <div className="login-left">
        <div className="background-chart chart1"></div>
        <div className="background-chart chart2"></div>
        <div className="background-chart chart3"></div>

        <div className="ticker-card card1"><span>AAPL</span><strong>$212.41</strong></div>
        <div className="ticker-card card2"><span>NVDA</span><strong>$174.80</strong></div>
        <div className="ticker-card card3"><span>TSLA</span><strong>$315.20</strong></div>
        <div className="ticker-card card4"><span>MSFT</span><strong>$502.66</strong></div>

        <div className="login-brand-minimal">
          <div className="brand-icon">TS</div>
          <h1>TradeStreamX</h1>
          
        </div>
      </div>

      <div className="login-right">
        <div className="login-card">
          <div className="card-header">
            
            <h2>{mode === "login" ? "Welcome Back" : "Create Account"}</h2>
          </div>

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <div className="field">
                <label>Full Name</label>
                <input value={name} onChange={(e)=>setName(e.target.value)} placeholder="John Doe" required />
              </div>
            )}

            <div className="field">
              <label>Email</label>
              <input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="you@example.com" required />
            </div>

            <div className="field">
              <label>Password</label>
              <input type="password" value={password} onChange={(e)=>setPassword(e.target.value)} placeholder="••••••••" required />
            </div>

            <button className="login-btn" type="submit" disabled={loading}>
              {loading ? "Signing In..." : (mode==="login" ? "Sign In" : "Create Account")}
            </button>

            {error && <div className="error-msg">{error}</div>}
          </form>

          <div className="switch-mode">
            {mode==="login" ? (
              <>New here?<button type="button" onClick={()=>setMode("signup")}>Create account</button></>
            ) : (
              <>Already have an account?<button type="button" onClick={()=>setMode("login")}>Sign in</button></>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
