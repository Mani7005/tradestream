import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./lib/authContext.jsx";
import Landing from "./pages/Landing.jsx";
import Login from "./pages/Login.jsx";
import Terminal from "./pages/Terminal.jsx";

export default function App() {
  const { token } = useAuth();
  const signedOut = (page) => (token ? <Navigate to="/dashboard" replace /> : page);
  return (
    <Routes>
      <Route path="/" element={signedOut(<Landing />)} />
      <Route path="/login" element={signedOut(<Login />)} />
      <Route path="/signup" element={signedOut(<Login creating />)} />
      <Route path="/dashboard" element={token ? <Terminal /> : <Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
