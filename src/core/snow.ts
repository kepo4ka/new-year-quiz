import { prefersReducedMotion } from '../ui/dom';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  sway: number;
  alpha: number;
}

/** Падающий снег на фоновом canvas. Возвращает функцию остановки. */
export function startSnow(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let flakes: Flake[] = [];
  let raf = 0;
  let stopped = false;

  const reduced = prefersReducedMotion();

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spawn();
  };

  const spawn = () => {
    const count = reduced ? 0 : Math.min(130, Math.round((width * height) / 22000));
    flakes = Array.from({ length: count }, () => makeFlake(true));
  };

  const makeFlake = (anywhere: boolean): Flake => ({
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -10,
    r: 0.9 + Math.random() * 2.4,
    vy: 0.25 + Math.random() * 1.05,
    vx: -0.25 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    sway: 0.3 + Math.random() * 0.9,
    alpha: 0.3 + Math.random() * 0.6,
  });

  const draw = (time: number) => {
    if (stopped) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff8ea';
    for (const f of flakes) {
      f.phase += 0.008;
      f.x += f.vx + Math.sin(f.phase) * f.sway * 0.4;
      f.y += f.vy;
      if (f.y > height + 12 || f.x < -20 || f.x > width + 20) {
        Object.assign(f, makeFlake(false), { x: Math.random() * width, y: f.x < -20 || f.x > width + 20 ? Math.random() * height : -10 });
      }
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!reduced) raf = requestAnimationFrame(draw);
    void time;
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
    } else if (!reduced && !stopped) {
      raf = requestAnimationFrame(draw);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  raf = requestAnimationFrame(draw);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
