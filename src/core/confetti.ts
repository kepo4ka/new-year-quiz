import confetti from 'canvas-confetti';
import { prefersReducedMotion } from '../ui/dom';

const COLORS = ['#c0392b', '#f2c14e', '#17694c', '#fff8ea', '#ffd97a', '#d9543f'];
const STAR_COLORS = ['#f2c14e', '#ffd97a', '#fff8ea', '#ffe9b0'];

function allowed(): boolean {
  return !prefersReducedMotion();
}

/** Небольшой салют из точки (координаты в долях экрана 0..1). */
export function burstAt(x = 0.5, y = 0.5, strength = 1): void {
  if (!allowed()) return;
  confetti({
    particleCount: Math.round(46 * strength),
    spread: 74,
    startVelocity: 36,
    origin: { x, y },
    colors: COLORS,
    shapes: ['square', 'circle'],
    scalar: 0.9,
    ticks: 170,
    disableForReducedMotion: true,
  });
  if (strength >= 0.8) {
    confetti({
      particleCount: Math.round(12 * strength),
      spread: 110,
      startVelocity: 28,
      origin: { x, y },
      colors: STAR_COLORS,
      shapes: ['star'],
      scalar: 1.1,
      ticks: 190,
      disableForReducedMotion: true,
    });
  }
}

/** Звёздный всплеск — акцент на правильном ответе. */
export function starBurst(x = 0.5, y = 0.4, strength = 1): void {
  if (!allowed()) return;
  confetti({
    particleCount: Math.round(22 * strength),
    spread: 100,
    startVelocity: 32,
    gravity: 0.85,
    decay: 0.92,
    origin: { x, y },
    colors: STAR_COLORS,
    shapes: ['star'],
    scalar: 1.15,
    ticks: 210,
    disableForReducedMotion: true,
  });
}

/** Залп с двух нижних углов. */
export function sideCannons(): void {
  if (!allowed()) return;
  const shot = (angle: number, originX: number): void => {
    confetti({
      particleCount: 60,
      spread: 62,
      startVelocity: 52,
      colors: COLORS,
      shapes: ['square', 'circle'],
      ticks: 220,
      angle,
      origin: { x: originX, y: 0.9 },
      disableForReducedMotion: true,
    });
  };
  shot(60, 0);
  shot(120, 1);
  window.setTimeout(() => {
    confetti({ particleCount: 16, spread: 70, startVelocity: 40, angle: 70, origin: { x: 0.05, y: 0.9 }, colors: STAR_COLORS, shapes: ['star'], ticks: 200, disableForReducedMotion: true });
    confetti({ particleCount: 16, spread: 70, startVelocity: 40, angle: 110, origin: { x: 0.95, y: 0.9 }, colors: STAR_COLORS, shapes: ['star'], ticks: 200, disableForReducedMotion: true });
  }, 160);
}

/** Снежный дождь на несколько секунд: финал игры. */
export function celebrate(durationMs = 5000): () => void {
  if (!allowed()) return () => undefined;
  const end = Date.now() + durationMs;
  let stopped = false;
  let timer = 0;
  const tick = () => {
    if (stopped || Date.now() > end) return;
    const star = Math.random() < 0.3;
    confetti({
      particleCount: star ? 3 : 5,
      spread: 90,
      startVelocity: 22,
      gravity: 0.55,
      ticks: 200,
      scalar: 0.85,
      colors: star ? STAR_COLORS : COLORS,
      shapes: star ? ['star'] : ['circle', 'square'],
      origin: { x: Math.random(), y: -0.05 },
      disableForReducedMotion: true,
    });
    timer = window.setTimeout(tick, 55);
  };
  tick();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}

/** Звёздный фейерверк в верхней половине экрана: несколько залпов подряд. */
export function fireworks(durationMs = 6000): () => void {
  if (!allowed()) return () => undefined;
  const end = Date.now() + durationMs;
  let stopped = false;
  let timer = 0;
  let echo = 0;

  const launch = () => {
    if (stopped || Date.now() > end) return;
    const x = 0.16 + Math.random() * 0.68;
    const y = 0.14 + Math.random() * 0.34;
    const stars = Math.random() < 0.6;
    confetti({
      particleCount: 44 + Math.floor(Math.random() * 26),
      spread: 360,
      startVelocity: 22 + Math.random() * 10,
      gravity: 0.68,
      decay: 0.925,
      scalar: 1.05,
      ticks: 220,
      shapes: stars ? ['star'] : ['circle', 'square'],
      colors: stars ? STAR_COLORS : COLORS,
      origin: { x, y },
      disableForReducedMotion: true,
    });
    echo = window.setTimeout(() => {
      if (stopped) return;
      confetti({
        particleCount: 16,
        spread: 210,
        startVelocity: 34,
        gravity: 0.95,
        decay: 0.9,
        ticks: 150,
        scalar: 0.85,
        shapes: ['star'],
        colors: STAR_COLORS,
        origin: { x, y },
        disableForReducedMotion: true,
      });
    }, 170);
    timer = window.setTimeout(launch, 340 + Math.random() * 420);
  };
  launch();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    window.clearTimeout(echo);
  };
}
