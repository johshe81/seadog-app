export const clock = (seconds: number) => {
  const s = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
