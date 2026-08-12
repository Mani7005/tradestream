import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, setAuthToken } from "./api.js";
import { connectSocket, disconnectSocket } from "./socket.js";

const AuthContext = createContext(null);

// Keys for localStorage
const TOKEN_KEY = "tradestream_token";
const USER_KEY = "tradestream_user";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Restore session from localStorage on mount
  useEffect(() => {
    const savedToken = localStorage.getItem(TOKEN_KEY);
    const savedUser = localStorage.getItem(USER_KEY);
    
    if (savedToken && savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser);
        setToken(savedToken);
        setUser(parsedUser);
        setAuthToken(savedToken);
        connectSocket(savedToken);
      } catch (err) {
        console.error("Failed to restore session:", err);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }
    setLoading(false);
  }, []);

  const applySession = useCallback((newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
    setAuthToken(newToken);
    
    // Persist to localStorage
    localStorage.setItem(TOKEN_KEY, newToken);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
    
    connectSocket(newToken);
  }, []);

  const login = useCallback(
    async (email, password) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.post("/auth/login", { email, password });
        applySession(data.token, data.user);
      } catch (err) {
        const errorMsg = err.response?.data?.error || "Login failed";
        setError(errorMsg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [applySession]
  );

  const signup = useCallback(
    async (name, email, password) => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api.post("/auth/signup", { name, email, password });
        applySession(data.token, data.user);
      } catch (err) {
        const errorMsg = err.response?.data?.error || "Signup failed";
        setError(errorMsg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setAuthToken(null);
    
    // Clear localStorage
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    
    disconnectSocket();
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return (
    <AuthContext.Provider 
      value={{ 
        user, 
        token, 
        loading, 
        error, 
        login, 
        signup, 
        logout, 
        setUser,
        clearError 
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
