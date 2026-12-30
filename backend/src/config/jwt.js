// The one place the JWT signing secret is read. Anyone who knows this secret can
// create a valid login token for any user, so there is deliberately no default:
// the server refuses to start instead of running with a guessable value.
const MIN_LENGTH = 32;

// Example values that have been published in this repository.
const PLACEHOLDER = /change_?me|change_this|super_?secret/i;

const HOW_TO_FIX =
  "Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"";

export function readJwtSecret(env = process.env) {
  const secret = env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error(`JWT_SECRET is not set. ${HOW_TO_FIX}`);
  }
  if (PLACEHOLDER.test(secret)) {
    throw new Error(`JWT_SECRET is still an example value that is public on GitHub. ${HOW_TO_FIX}`);
  }
  if (secret.length < MIN_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_LENGTH} characters. ${HOW_TO_FIX}`);
  }
  return secret;
}

export const JWT_SECRET = readJwtSecret();
export const JWT_EXPIRATION = process.env.JWT_EXPIRATION || "12h";
