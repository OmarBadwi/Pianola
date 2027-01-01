import { HANDS } from './view.js';

const LABELS = 18; // pixels along the top for the bar numbers

// Draws the whole song small: every note, a line at each bar, and as many bar numbers as fit.
export function drawTimeline(canvas, notes, bars) {
  const { clientWidth: width, clientHeight: height } = canvas;
  canvas.width = Math.round(width * devicePixelRatio);
  canvas.height = Math.round(height * devicePixelRatio);
  if (!width || !notes.length) return;
  const ctx = canvas.getContext('2d');
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const start = bars[0];
  const scale = width / (bars.at(-1) - start); // pixels per second
  const x = (time) => (time - start) * scale;

  let step = 1; // doubles, so the numbers follow phrases: 1, 5, 9, or 1, 9, 17
  while ((width / (bars.length - 1)) * step < 32) step *= 2;
  ctx.font = '11px Inter, system-ui, sans-serif';
  bars.slice(0, -1).forEach((time, i) => {
    const numbered = i % step === 0;
    ctx.fillStyle = numbered ? '#4a443b' : '#211e1b';
    ctx.fillRect(x(time), numbered ? 0 : LABELS, 1, height);
    ctx.fillStyle = '#aaa294';
    if (numbered) ctx.fillText(i + 1, x(time) + 4, 12);
  });

  const pitches = notes.map(({ note }) => note);
  const low = Math.min(...pitches);
  const row = (height - LABELS - 6) / (Math.max(...pitches) - low + 1);
  for (const { note, time, duration, hand } of notes) {
    ctx.fillStyle = `rgb(${HANDS[hand]})`;
    const top = height - 3 - (note - low + 1) * row;
    ctx.fillRect(x(time), top, Math.max(duration * scale - 0.5, 1), Math.max(row, 2));
  }
}
