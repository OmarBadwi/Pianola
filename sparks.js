// The glowing smoke that rises from the line where a note lands. Places and speeds are in white-key
// widths, with y upwards from the line, so it keeps its look at any size.
const MOST = 900; // at once, so that dense songs stay smooth
const SPRITE = 64; // pixels

let sparks = [];

const between = (low, high) => low + Math.random() * (high - low);

// Adds smoke and glitter at x. Everything from one note has the same seed, so that it swirls together.
export function addSparks({ x, width, hand, seed }, puffs, dots) {
  for (let i = 0; i < puffs + dots && sparks.length < MOST; i++) {
    const puff = i < puffs;
    sparks.push({
      puff,
      hand,
      seed,
      x: x + between(-0.35, 0.35) * width,
      y: between(0, 0.3),
      rise: between(3, 6),
      size: puff ? between(0.9, 1.8) : between(0.1, 0.26),
      strength: puff ? between(0.5, 0.9) : between(0.6, 1),
      turn: between(0, 6.3),
      look: Math.floor(Math.random() * 3),
      age: 0,
      life: puff ? between(0.9, 1.7) : between(0.9, 1.9),
    });
  }
}

// Moves everything on, and returns how many are left.
export function moveSparks(seconds) {
  for (const spark of sparks) {
    const { x, y, seed, age } = spark;
    const slowing = Math.exp(-1.2 * age);
    // A smooth field of currents pulls the cloud into wisps.
    spark.x += (Math.sin(1.9 * y + seed + 1.5 * age) * 0.7 + Math.sin(4.3 * y - 2.7 * x + seed) * 0.6) * seconds;
    spark.y += (spark.rise * slowing + Math.cos(3.1 * x + 2 * y + seed) * 0.5) * seconds;
    spark.turn += seconds * 0.6;
    spark.age += seconds;
  }
  sparks = sparks.filter(({ age, life }) => age < life);
  return sparks.length;
}

// Drawing many soft circles each frame is slow, so each hand's are drawn once and then copied.
const sprites = new Map();
function spritesFor(hand, tint) {
  if (sprites.get(hand)?.tint === tint) return sprites.get(hand);
  const paint = (draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SPRITE;
    draw(canvas.getContext('2d'));
    return canvas;
  };
  const soft = (ctx, x, y, radius, strength) => {
    const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, `rgba(255, 255, 255, ${strength})`);
    fill.addColorStop(0.4, `rgba(${tint}, ${strength * 0.5})`);
    fill.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = fill;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  const middle = SPRITE / 2;
  const made = {
    tint,
    dot: paint((ctx) => soft(ctx, middle, middle, middle, 1)),
    // Uneven, like a wisp of smoke: many small soft spots, thinner away from the middle.
    puffs: [0, 1, 2].map(() =>
      paint((ctx) => {
        soft(ctx, middle, middle, middle, 0.18);
        for (let i = 0; i < 70; i++) {
          const angle = between(0, 6.3);
          const away = Math.random() * middle * 0.75;
          soft(ctx, middle + Math.cos(angle) * away, middle + Math.sin(angle) * away, between(2, 7), 0.35 * (1 - away / middle));
        }
      }),
    ),
  };
  sprites.set(hand, made);
  return made;
}

// toX turns a place in white-key widths into pixels. tints: hand -> "r, g, b".
export function drawSparks(ctx, { toX, lineY, unit, tints }) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const { puff, hand, x, y, size, strength, turn, look, age, life } of sparks) {
    const made = spritesFor(hand, tints[hand]);
    const left = 1 - age / life;
    const twinkle = puff ? 1 : 0.65 + 0.35 * Math.sin(age * 22 + turn * 5);
    ctx.globalAlpha = strength * twinkle * Math.min(age / 0.05, 1) * left ** 1.3;
    const pixels = size * unit * (puff ? 1 + age * 0.7 : 1);
    ctx.save();
    ctx.translate(toX(x), lineY - y * unit);
    if (puff) ctx.rotate(turn);
    ctx.drawImage(puff ? made.puffs[look] : made.dot, -pixels / 2, -pixels / 2, pixels, pixels);
    ctx.restore();
  }
  ctx.restore();
}
