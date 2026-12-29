// Números abreviados como en los incrementales: 1,1K · 15,4K · 2,3M · 4B.
const trim = (x) => {
  if (x >= 100) return String(Math.floor(x));
  return String(Math.floor(x * 10) / 10).replace('.', ',');
};

export function fmt(n) {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  if (n < 1e6) return trim(n / 1e3) + 'K';
  if (n < 1e9) return trim(n / 1e6) + 'M';
  return trim(n / 1e9) + 'B';
}

export function clock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
