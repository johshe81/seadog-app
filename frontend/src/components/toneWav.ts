// A 440 Hz tone built in the browser, so stories need no audio fixture.
export function toneWav(seconds: number) {
  const rate = 8000, n = rate * seconds;
  const view = new DataView(new ArrayBuffer(44 + n));
  const text = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + n, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, n, true);
  for (let i = 0; i < n; i++) view.setUint8(44 + i, 128 + 40 * Math.sin((2 * Math.PI * 440 * i) / rate));
  return URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
}
