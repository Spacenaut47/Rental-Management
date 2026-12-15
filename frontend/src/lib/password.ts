export const PASSWORD_REQUIREMENTS_HINT =
  "Use at least 8 characters with uppercase, lowercase, a digit, and a special character.";

/** Returns the human-readable problems with a new password (empty when valid). */
export function validatePassword(password: string, confirmPassword: string): string[] {
  const issues: string[] = [];
  if (password.length < 8) issues.push("Password must be at least 8 characters.");
  if (!/[A-Z]/.test(password)) issues.push("Password needs an uppercase letter.");
  if (!/[a-z]/.test(password)) issues.push("Password needs a lowercase letter.");
  if (!/[0-9]/.test(password)) issues.push("Password needs a digit.");
  if (!/[^a-zA-Z0-9]/.test(password)) issues.push("Password needs a special character.");
  if (confirmPassword !== password) issues.push("Passwords do not match.");
  return issues;
}
