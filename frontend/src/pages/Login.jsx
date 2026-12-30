import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/authContext.jsx";
import "./public.css";

export default function Login({ creating = false }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [slow, setSlow] = useState(false);
  const { login, signup, error, loading, clearError } = useAuth();

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [loading]);

  const field = (name) => ({
    name, value: form[name], required: true,
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });

  async function submit(e) {
    e.preventDefault();
    try {
      // Once signed in, the app moves on to the terminal by itself.
      if (creating) await signup(form.name, form.email, form.password);
      else await login(form.email, form.password);
    } catch {
      // The reason is shown below the form.
    }
  }

  return (
    <main className="signin">
      <Link to="/" className="wordmark">TradeStream</Link>
      <h1>{creating ? "Open a practice account" : "Sign in"}</h1>
      <p>{creating ? "You start with $100,000 of practice money." : "Welcome back."}</p>
      <form onSubmit={submit}>
        {creating && (
          <label className="field"><span>Name</span><input {...field("name")} minLength={2} maxLength={100} autoComplete="name" /></label>
        )}
        <label className="field"><span>Email</span><input {...field("email")} type="email" autoComplete="email" /></label>
        <label className="field">
          <span>Password{creating && " (at least 6 characters)"}</span>
          <input {...field("password")} type="password" minLength={creating ? 6 : undefined} autoComplete={creating ? "new-password" : "current-password"} />
        </label>
        <button className="button" type="submit" disabled={loading}>
          {loading ? (creating ? "Opening account…" : "Signing in…") : (creating ? "Open account" : "Sign in")}
        </button>
        {slow && <div className="message">The free server is waking up. This can take up to a minute.</div>}
        {error && <div className="message down" role="alert">{error}</div>}
      </form>
      <p>
        {creating ? "Already have an account? " : "New here? "}
        <Link className="link" to={creating ? "/login" : "/signup"} onClick={clearError}>
          {creating ? "Sign in" : "Open a practice account"}
        </Link>
      </p>
    </main>
  );
}
