import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db.js";
import { signToken, requireAuth } from "../middleware/auth.js";

const router = Router();

// Validation helpers
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function isValidPassword(password) {
  return password && password.length >= 6;
}

// Sign Up
router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;

  // Validation
  if (!name || !email || !password) {
    return res.status(400).json({ 
      error: "name, email and password are required",
      code: "MISSING_FIELDS"
    });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ 
      error: "Invalid email format",
      code: "INVALID_EMAIL"
    });
  }

  if (!isValidPassword(password)) {
    return res.status(400).json({ 
      error: "Password must be at least 6 characters",
      code: "WEAK_PASSWORD"
    });
  }

  if (name.length < 2 || name.length > 100) {
    return res.status(400).json({ 
      error: "Name must be between 2 and 100 characters",
      code: "INVALID_NAME"
    });
  }

  try {
    // Check if email already exists
    const existing = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [email.toLowerCase()]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ 
        error: "Email already registered",
        code: "EMAIL_EXISTS"
      });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash) 
       VALUES ($1, $2, $3)
       RETURNING id, name, email, balance, created_at`,
      [name, email.toLowerCase(), passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    console.log(`[auth] new user registered: ${user.email}`);

    res.status(201).json({ 
      token, 
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        balance: user.balance,
        createdAt: user.created_at
      }
    });
  } catch (err) {
    console.error("[auth] signup error:", err);
    res.status(500).json({ 
      error: "Internal server error",
      code: "SIGNUP_ERROR"
    });
  }
});

// Login
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  // Validation
  if (!email || !password) {
    return res.status(400).json({ 
      error: "email and password are required",
      code: "MISSING_FIELDS"
    });
  }

  try {
    // Find user
    const result = await pool.query(
      "SELECT id, name, email, password_hash, balance, created_at FROM users WHERE email = $1",
      [email.toLowerCase()]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ 
        error: "Invalid credentials",
        code: "INVALID_CREDENTIALS"
      });
    }

    // Verify password
    const passwordValid = await bcrypt.compare(password, user.password_hash);

    if (!passwordValid) {
      return res.status(401).json({ 
        error: "Invalid credentials",
        code: "INVALID_CREDENTIALS"
      });
    }

    // Update last login
    await pool.query(
      "UPDATE users SET last_login = now() WHERE id = $1",
      [user.id]
    );

    const token = signToken(user);

    console.log(`[auth] user logged in: ${user.email}`);

    res.json({ 
      token, 
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        balance: user.balance,
        createdAt: user.created_at
      }
    });
  } catch (err) {
    console.error("[auth] login error:", err);
    res.status(500).json({ 
      error: "Internal server error",
      code: "LOGIN_ERROR"
    });
  }
});

// Get current user profile
router.get("/profile", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, country, timezone, balance, 
              total_deposits, total_withdrawals, profile_image_url, 
              is_active, last_login, created_at, updated_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({ 
        error: "User not found",
        code: "USER_NOT_FOUND"
      });
    }

    res.json({ user });
  } catch (err) {
    console.error("[auth] get profile error:", err);
    res.status(500).json({ 
      error: "Internal server error",
      code: "PROFILE_ERROR"
    });
  }
});

// Update user profile
router.put("/profile", requireAuth, async (req, res) => {
  const { name, phone, country, timezone } = req.body;

  try {
    const updates = [];
    const values = [];
    let paramCount = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramCount++}`);
      values.push(name);
    }

    if (phone !== undefined) {
      updates.push(`phone = $${paramCount++}`);
      values.push(phone);
    }

    if (country !== undefined) {
      updates.push(`country = $${paramCount++}`);
      values.push(country);
    }

    if (timezone !== undefined) {
      updates.push(`timezone = $${paramCount++}`);
      values.push(timezone);
    }

    if (updates.length === 0) {
      return res.status(400).json({ 
        error: "No fields to update",
        code: "NO_UPDATES"
      });
    }

    values.push(req.user.id);
    const sql = `UPDATE users SET ${updates.join(", ")} WHERE id = $${paramCount} RETURNING id, name, email, phone, country, timezone`;

    const result = await pool.query(sql, values);
    const user = result.rows[0];

    res.json({ user });
  } catch (err) {
    console.error("[auth] update profile error:", err);
    res.status(500).json({ 
      error: "Internal server error",
      code: "UPDATE_ERROR"
    });
  }
});

// Change password
router.post("/change-password", requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ 
      error: "currentPassword and newPassword are required",
      code: "MISSING_FIELDS"
    });
  }

  if (!isValidPassword(newPassword)) {
    return res.status(400).json({ 
      error: "New password must be at least 6 characters",
      code: "WEAK_PASSWORD"
    });
  }

  try {
    const result = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [req.user.id]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({ 
        error: "User not found",
        code: "USER_NOT_FOUND"
      });
    }

    const passwordValid = await bcrypt.compare(currentPassword, user.password_hash);

    if (!passwordValid) {
      return res.status(401).json({ 
        error: "Current password is incorrect",
        code: "INVALID_PASSWORD"
      });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    await pool.query(
      "UPDATE users SET password_hash = $1 WHERE id = $2",
      [newPasswordHash, req.user.id]
    );

    res.json({ message: "Password changed successfully" });
  } catch (err) {
    console.error("[auth] change password error:", err);
    res.status(500).json({ 
      error: "Internal server error",
      code: "CHANGE_PASSWORD_ERROR"
    });
  }
});

// Logout (client-side primarily, but can be used for server-side cleanup)
router.post("/logout", requireAuth, async (req, res) => {
  // Could implement token blacklist here if needed
  res.json({ message: "Logged out successfully" });
});

export default router;
