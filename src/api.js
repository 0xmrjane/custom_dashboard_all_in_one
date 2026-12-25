export async function getJson(path, signal) {
  const response = await fetch(path, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

export const money = (value, digits = 2) => Number(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const signedMoney = value => `${Number(value) > 0 ? '+' : ''}${money(value)}`;
export const percent = value => `${money(value)}%`;
export const dateTime = value => value ? new Date(Number(value)).toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
export const age = seconds => seconds == null ? '—' : seconds < 60 ? `${Math.round(seconds)} วินาที` : seconds < 3600 ? `${Math.round(seconds / 60)} นาที` : `${Math.round(seconds / 3600)} ชม.`;
