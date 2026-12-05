export const PASSWORD_HINT = 'At least 8 characters with uppercase, lowercase and a number; at most 72 UTF-8 bytes.';
export const validPasswordInput = p => typeof p === 'string' && p.length > 0 && !p.includes('\0') && new TextEncoder().encode(p).length <= 72;
export const strongPassword = p => validPasswordInput(p) && [...p].length >= 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[0-9]/.test(p);

export function validateRegistration(v) {
  const e = {};
  if (!v.full_name || v.full_name.trim().length < 2) e.full_name = 'Enter your name.';
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(v.username)) e.username = 'Use 3–40 letters, numbers, dots, dashes or underscores.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) e.email = 'Enter a valid email address.';
  if (!strongPassword(v.password)) e.password = PASSWORD_HINT;
  if (v.password !== v.confirm_password) e.confirm_password = 'Passwords do not match.';
  if (!v.accept_terms) e.accept_terms = 'You must accept the Terms and Privacy Notice.';
  return e;
}
