import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "supersecret_change_me";
const JWT_EXPIRATION = process.env.JWT_EXPIRATION || "12h";

export function signToken(user) {
  return jwt.sign(
    { 
      id: user.id, 
      email: user.email,
      name: user.name
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRATION }
  );
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ 
      error: "Missing or invalid Authorization header",
      code: "AUTH_MISSING"
    });
  }
  
  const token = header.slice("Bearer ".length);
  
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ 
        error: "Token expired",
        code: "TOKEN_EXPIRED"
      });
    }
    
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ 
        error: "Invalid token",
        code: "TOKEN_INVALID"
      });
    }
    
    return res.status(401).json({ 
      error: "Authentication failed",
      code: "AUTH_FAILED"
    });
  }
}

// Optional auth - doesn't fail if no token, just sets req.user if valid
export function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  
  if (!header || !header.startsWith("Bearer ")) {
    return next();
  }
  
  const token = header.slice("Bearer ".length);
  
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
  } catch (err) {
    console.warn("[auth] optional auth token invalid:", err.message);
  }
  
  next();
}

export { JWT_SECRET, JWT_EXPIRATION };
