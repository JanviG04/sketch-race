import { readFileSync } from 'node:fs';

const grid = 24;
const cells = grid * grid;
const filled = 100;
const diagonal = Math.SQRT2;
const corpus = JSON.parse(readFileSync(new URL('./quickdraw-samples.json', import.meta.url), 'utf8'));
export const hardLabels = ['eyeglasses', 'guitar', 'helicopter', 'hourglass', 'butterfly', 'snowflake'];
export const labels = Object.keys(corpus).filter(label => !hardLabels.includes(label));

function features(strokes) {
  const xs = strokes.flatMap(stroke => stroke[0]);
  const ys = strokes.flatMap(stroke => stroke[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const width = Math.max(...xs) - x0;
  const height = Math.max(...ys) - y0;
  if (Math.max(width, height) < 14) return null;
  const scale = (grid - 3) / Math.max(width, height);
  const left = (grid - 1 - width * scale) / 2;
  const top = (grid - 1 - height * scale) / 2;
  const ink = new Set();
  const mark = (x, y) => ink.add(Math.round(y) * grid + Math.round(x));

  for (const [sx, sy] of strokes) {
    let x = left + (sx[0] - x0) * scale;
    let y = top + (sy[0] - y0) * scale;
    mark(x, y);
    for (let i = 1; i < sx.length; i++) {
      const nextX = left + (sx[i] - x0) * scale;
      const nextY = top + (sy[i] - y0) * scale;
      const steps = Math.ceil(Math.max(Math.abs(nextX - x), Math.abs(nextY - y)));
      for (let step = 1; step <= steps; step++) {
        mark(x + (nextX - x) * step / steps, y + (nextY - y) * step / steps);
      }
      x = nextX;
      y = nextY;
    }
  }

  const distance = new Float32Array(cells).fill(filled);
  for (const index of ink) distance[index] = 0;
  for (let i = 0; i < cells; i++) {
    const x = i % grid;
    if (x > 0) distance[i] = Math.min(distance[i], distance[i - 1] + 1);
    if (i < grid) continue;
    distance[i] = Math.min(distance[i], distance[i - grid] + 1);
    if (x > 0) distance[i] = Math.min(distance[i], distance[i - grid - 1] + diagonal);
    if (x < grid - 1) distance[i] = Math.min(distance[i], distance[i - grid + 1] + diagonal);
  }
  for (let i = cells - 1; i >= 0; i--) {
    const x = i % grid;
    if (x < grid - 1) distance[i] = Math.min(distance[i], distance[i + 1] + 1);
    if (i >= cells - grid) continue;
    distance[i] = Math.min(distance[i], distance[i + grid] + 1);
    if (x > 0) distance[i] = Math.min(distance[i], distance[i + grid - 1] + diagonal);
    if (x < grid - 1) distance[i] = Math.min(distance[i], distance[i + grid + 1] + diagonal);
  }
  return { distance, ink: [...ink], strokes: strokes.length };
}

function difference(a, b) {
  let forward = 0;
  let backward = 0;
  for (const index of a.ink) forward += b.distance[index];
  for (const index of b.ink) backward += a.distance[index];
  return (forward / a.ink.length + backward / b.ink.length) / 2
    + 0.12 * Math.abs(Math.log(a.strokes / b.strokes));
}

export function createJudge(examples) {
  const prototypes = Object.entries(examples).map(([label, sketches]) =>
    [label, sketches.map(features).filter(Boolean)]);
  return strokes => {
    const sketch = features(strokes);
    if (!sketch) return 'unknown';
    let nearest = 'unknown';
    let best = 2.15;
    for (const [label, samples] of prototypes) {
      const distances = samples.map(sample => difference(sketch, sample)).sort((a, b) => a - b);
      const score = (distances[0] * 2 + distances[1] + distances[2]) / 4;
      if (score < best) {
        nearest = label;
        best = score;
      }
    }
    return nearest;
  };
}

function examplesFor(categories) {
  return Object.fromEntries(categories.map(label => [label, corpus[label].slice(0, 100)]));
}

const recognizeClassic = createJudge(examplesFor(labels));
const recognizeHard = createJudge(examplesFor([...labels, ...hardLabels]));

export function recognize(strokes, difficulty = 'classic') {
  return (difficulty === 'hard' ? recognizeHard : recognizeClassic)(strokes);
}
