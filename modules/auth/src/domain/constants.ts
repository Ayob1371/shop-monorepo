export const SESSION_EXPIRY_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const IMPERSONATION_EXPIRY_MS = 1000 * 60 * 60 * 1; // 1 hour

// Tuned for Termux to prevent CPU blocking
export const ARGON2_CONFIG = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
