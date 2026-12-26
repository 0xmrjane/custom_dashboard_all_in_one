export async function getJson(path, signal) {
  const response = await fetch(path, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

export async function postJson(path, body = {}) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

export const money = (value, digits = 2) =>
  Number(value ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

export const signedMoney = (value, digits = 2) => {
  const n = Number(value ?? 0);
  return `${n > 0 ? '+' : ''}${money(n, digits)}`;
};

export const signedDollar = (value, digits = 2) => {
  const n = Number(value ?? 0);
  const abs = money(Math.abs(n), digits);
  return n < 0 ? `-$${abs}` : n > 0 ? `+$${abs}` : `$${abs}`;
};

export const percent = (value, digits = 2) => `${money(value, digits)}%`;

export const dateTime = (value) =>
  value
    ? new Date(Number(value)).toLocaleString('th-TH', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

export const shortDateTime = (msc) => {
  if (!msc || Number(msc) <= 0) return '—';
  const d = new Date(Number(msc));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const holdTime = (entryMsc, exitMsc) => {
  if (!entryMsc || !exitMsc || Number(exitMsc) < Number(entryMsc)) return '—';
  const sec = Math.floor((Number(exitMsc) - Number(entryMsc)) / 1000);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
};

export const age = (seconds) =>
  seconds == null
    ? '—'
    : seconds < 60
      ? `${Math.max(0, Math.round(seconds))} วินาที`
      : seconds < 3600
        ? `${Math.round(seconds / 60)} นาที`
        : `${Math.round(seconds / 3600)} ชม.`;
