const PASSWORD_MESSAGE = 'Use at least 8 characters with uppercase, lowercase and a number, and at most 72 UTF-8 bytes.';
const validPasswordInput = value => typeof value === 'string' && value.length > 0 && !value.includes('\0') && Buffer.byteLength(value, 'utf8') <= 72;
const strongPassword = value => validPasswordInput(value) && [...value].length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);
module.exports = { validPasswordInput, strongPassword, PASSWORD_MESSAGE };
