/**
 * Beyond the length and letter-and-digit rule: refuses passwords that are easy to guess for this
 * person. Returns why, or null when the password is fine. Kept short on purpose: long lists of rules
 * push people to write passwords down.
 */
const COMMON = new Set([
  'password1', 'password12', 'password123', 'password1234', 'passw0rd123', 'qwerty1234', 'qwerty12345', 'qwertyuiop1', '1q2w3e4r5t', '1qaz2wsx3edc',
  'abc1234567', 'abcd123456', 'welcome123', 'welcome1234', 'letmein123', 'admin12345', 'admin123456', 'changeme123', 'iloveyou123', 'dubai12345',
  'dubai123456', 'monkey12345', 'football123', 'sunshine123', 'trustno1234', 'princess123', 'test123456', 'p@ssw0rd123', 'realestate1', 'property123',
]);

export function weakPasswordReason(password: string, person: { email: string; name: string }): string | null {
  const p = password.toLowerCase();
  if (COMMON.has(p)) return 'That password is too common. Choose one that is harder to guess.';
  if (/^(.)\1+\d*$/.test(p) || /^(0123456789|1234567890)/.test(p)) return 'That password is too easy to guess. Choose one that is harder to guess.';
  const local = person.email.toLowerCase().split('@')[0].replace(/[^a-z0-9]/g, '');
  if (local.length >= 4 && p.replace(/[^a-z0-9]/g, '').includes(local)) return 'Your password shouldn’t contain your email address.';
  const names = person.name.toLowerCase().split(/\s+/).filter((n) => n.length >= 4);
  if (names.some((n) => p.includes(n))) return 'Your password shouldn’t contain your name.';
  return null;
}
