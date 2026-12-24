import confetti from 'canvas-confetti';
import { prefersReducedMotion } from '../ui/dom';

const COLORS = ['#c0392b', '#f2c14e', '#1d6b50', '#fff8ea', '#e0a72e', '#d9543f'];

function allowed(): boolean {
  return !prefersReducedMotion();
}

/** Небольшой салют из точки (координаты в долях экрана 0..1). */
export function burstAt(x = 0.5, y = 0.5, strength = 1): void {
  if (!allowed()) return;
  confetti({
    particleCount: Math.round(55 * strength),
    spread: 70,
    startVelocity: 38,
    origin: { x, y },
    colors: COLORS,
    scalar: 0.9,
    ticks: 160,
    disableForReducedMotion: true,
  });
}

/** Залп с двух нижних углов. */
export function sideCannons(): void {
  if (!allowed()) return;
  const common = { particleCount: 70, spread: 62, startVelocity: 52, colors: COLORS, ticks: 220, disableForReducedMotion: true };
  confetti({ ...common, angle: 60, origin: { x: 0, y: 0.85 } });
  confetti({ ...common, angle: 120, origin: { x: 1, y: 0.85 } });
}

/** Снежный дождь на несколько секунд: финал игры. */
export function celebrate(durationMs = 5000): () => void {
  if (!allowed()) return () => undefined;
  const end = Date.now() + durationMs;
  let raf = 0;
  let stopped = false;
  const tick = () => {
    if (stopped || Date.now() > end) return;
    confetti({
      particleCount: 5,
      spread: 90,
      startVelocity: 22,
      gravity: 0.55,
      ticks: 200,
      scalar: 0.85,
      colors: COLORS,
      origin: { x: Math.random(), y: -0.05 },
      disableForReducedMotion: true,
    });
    raf = requestAnimationFrame(() => setTimeout(tick, 60));
  };
  tick();
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}
