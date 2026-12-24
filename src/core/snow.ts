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
  depth: 0 | 1 | 2;
  rot: number;
  spin: number;
  kind: 'round' | 'star' | 'bokeh';
}

function makeBokehSprite(): HTMLCanvasElement {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,248,234,1)');
    grad.addColorStop(0.45, 'rgba(255,248,234,0.55)');
    grad.addColorStop(1, 'rgba(255,248,234,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

/** Трёхслойный снег: дальние точки, снежинки-звёзды и размытое боке на переднем плане. */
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
  const bokeh = makeBokehSprite();

  const pickKind = (): { depth: 0 | 1 | 2; r: number; vy: number; alpha: number; sway: number; kind: Flake['kind'] } => {
    const p = Math.random();
    if (p < 0.52) {
      return { depth: 0, r: 0.7 + Math.random() * 0.9, vy: 0.22 + Math.random() * 0.35, alpha: 0.32 + Math.random() * 0.34, sway: 0.2 + Math.random() * 0.35, kind: 'round' };
    }
    if (p < 0.86) {
      const star = Math.random() < 0.38;
      return {
        depth: 1,
        r: 1.3 + Math.random() * 1.2,
        vy: 0.45 + Math.random() * 0.55,
        alpha: 0.55 + Math.random() * 0.3,
        sway: 0.4 + Math.random() * 0.5,
        kind: star ? 'star' : 'round',
      };
    }
    const star = Math.random() < 0.45;
    return star
      ? { depth: 2, r: 2.4 + Math.random() * 1.2, vy: 0.85 + Math.random() * 0.6, alpha: 0.82 + Math.random() * 0.15, sway: 0.6 + Math.random() * 0.6, kind: 'star' }
      : { depth: 2, r: 9 + Math.random() * 13, vy: 0.45 + Math.random() * 0.55, alpha: 0.05 + Math.random() * 0.07, sway: 0.5 + Math.random() * 0.7, kind: 'bokeh' };
  };

  const makeFlake = (anywhere: boolean): Flake => {
    const base = pickKind();
    return {
      ...base,
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -20,
      vx: -0.18 + Math.random() * 0.36,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.028,
    };
  };

  const spawn = (): void => {
    const count = reduced ? 0 : Math.min(170, Math.round((width * height) / 15000));
    flakes = Array.from({ length: count }, () => makeFlake(true));
  };

  const resize = (): void => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spawn();
    if (reduced) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fff8ea';
      for (const fl of flakes) {
        ctx.globalAlpha = fl.alpha;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  };

  const drawStar = (fl: Flake): void => {
    ctx.strokeStyle = '#fff8ea';
    ctx.lineWidth = Math.max(0.9, fl.r * 0.42);
    ctx.lineCap = 'round';
    for (let a = 0; a < 3; a++) {
      const angle = fl.rot + (a * Math.PI) / 3;
      const dx = Math.cos(angle) * fl.r * 1.9;
      const dy = Math.sin(angle) * fl.r * 1.9;
      ctx.beginPath();
      ctx.moveTo(fl.x - dx, fl.y - dy);
      ctx.lineTo(fl.x + dx, fl.y + dy);
      ctx.stroke();
    }
  };

  const draw = (time: number): void => {
    if (stopped) return;
    ctx.clearRect(0, 0, width, height);
    const wind = Math.sin(time * 0.00035) * 0.4 + Math.sin(time * 0.00011) * 0.22;

    for (const fl of flakes) {
      fl.phase += 0.007 * (fl.depth + 1) * 0.6;
      fl.x += fl.vx + wind * (0.35 + fl.depth * 0.35) + Math.sin(fl.phase) * fl.sway * 0.32;
      fl.y += fl.vy;
      fl.rot += fl.spin;

      if (fl.y > height + 24) {
        fl.y = -24;
        fl.x = Math.random() * width;
      }
      if (fl.x < -30) fl.x = width + 20;
      else if (fl.x > width + 30) fl.x = -20;

      ctx.globalAlpha = fl.alpha;
      if (fl.kind === 'bokeh') {
        ctx.drawImage(bokeh, fl.x - fl.r * 2, fl.y - fl.r * 2, fl.r * 4, fl.r * 4);
      } else if (fl.kind === 'star') {
        drawStar(fl);
      } else {
        ctx.fillStyle = '#fff8ea';
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (!reduced) raf = requestAnimationFrame(draw);
  };

  const onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
    } else if (!reduced && !stopped) {
      raf = requestAnimationFrame(draw);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  if (!reduced) raf = requestAnimationFrame(draw);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
