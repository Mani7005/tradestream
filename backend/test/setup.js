// Loaded before every test file by `npm test`. A random secret per run means no
// usable secret is ever written into the repository.
import { randomBytes } from "node:crypto";

process.env.JWT_SECRET = randomBytes(48).toString("hex");
