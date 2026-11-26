/** Same rules as the backend's Password schema (ai-job-apply-backend/src/schemas/index.ts). */
export const PASSWORD_HINT = 'At least 10 characters, with an upper-case letter, a lower-case letter and a number.';

/** Returns an error message, or null when the password is acceptable. */
export function validatePassword(password: string): string | null {
  if (password.length < 10) return 'Password must be at least 10 characters';
  if (password.length > 128) return 'Password must be at most 128 characters';
  if (!/[a-z]/.test(password)) return 'Password needs a lower-case letter';
  if (!/[A-Z]/.test(password)) return 'Password needs an upper-case letter';
  if (!/[0-9]/.test(password)) return 'Password needs a number';
  return null;
}
