/** Dialling codes offered beside the phone field: the UAE first, then where Dubai's buyers call from. */
export const DIAL_CODES: [string, string][] = [
  ['AE', '+971'], ['SA', '+966'], ['QA', '+974'], ['KW', '+965'], ['BH', '+973'], ['OM', '+968'], ['IN', '+91'], ['PK', '+92'], ['GB', '+44'], ['US', '+1'], ['RU', '+7'], ['CN', '+86'],
  ['EG', '+20'], ['JO', '+962'], ['LB', '+961'], ['IR', '+98'], ['TR', '+90'], ['DE', '+49'], ['FR', '+33'], ['IT', '+39'], ['ES', '+34'], ['NL', '+31'], ['CH', '+41'], ['UA', '+380'],
  ['UZ', '+998'], ['AZ', '+994'], ['BD', '+880'], ['LK', '+94'], ['PH', '+63'], ['SG', '+65'], ['HK', '+852'], ['AU', '+61'], ['ZA', '+27'], ['NG', '+234'], ['KE', '+254'], ['MA', '+212'],
];

/** A number as typed plus the chosen code: "050 123 4567" with +971 is "+971 50 123 4567". A number that has its own code (+ or 00) keeps it. */
export function withDialCode(phone: string | undefined, dial: string | undefined) {
  if (!phone) return phone;
  if (phone.startsWith('+')) return phone;
  if (phone.startsWith('00')) return `+${phone.slice(2)}`;
  if (!dial || !/^\+\d{1,4}$/.test(dial)) return phone;
  const code = dial.slice(1);
  const digits = phone.replace(/\D/g, '');
  // Typed with the code but without the plus: 971 50 123 4567.
  if (digits.startsWith(code) && digits.length >= code.length + 8) return `+${phone}`;
  // Italian numbers keep their first 0; everywhere else on the list it is dropped after the code.
  return `${dial} ${dial === '+39' ? phone : phone.replace(/^[\s(]*0[)\s]*/, '')}`;
}
