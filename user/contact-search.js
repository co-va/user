export function exactDirectoryPhone(value) {
  const query = String(value || '').trim();
  if (!/^\+?[\d\s().-]+$/.test(query)) return '';
  const digits = query.replace(/\D/g, '');
  if (query.startsWith('+')) {
    if (!/^[1-9]\d{9,14}$/.test(digits) || (digits.startsWith('7') && digits.length !== 11)) return '';
    return '+' + digits;
  }
  if (/^[78]\d{10}$/.test(digits)) return '+7' + digits.slice(1);
  if (/^\d{10}$/.test(digits)) return '+7' + digits;
  return '';
}
