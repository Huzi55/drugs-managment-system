export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 8 characters and include both letters and numbers.";

/**
 * Validates that a password meets the baseline pharmacy security policy:
 * at least 8 characters, containing at least one ASCII letter and one digit.
 * Returns null when valid, or a user-facing error message when invalid.
 */
export function validateStrongPassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    return PASSWORD_POLICY_MESSAGE;
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return PASSWORD_POLICY_MESSAGE;
  }
  return null;
}
