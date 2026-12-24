/** Фоновая сцена: ночное небо, аврора, луна, звёзды, холмы, еловый лес с огоньками деревни. */

function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const f = (n: number): string => n.toFixed(1);

function starsSvg(): string {
  const rnd = prng(20261231);
  const parts: string[] = [];
  for (let i = 0; i < 58; i++) {
    const x = f(6 + rnd() * 1428);
    const y = f(rnd() * 400);
    const r = (0.6 + rnd() * 1.25).toFixed(2);
    const d = (rnd() * 4).toFixed(2);
    const t = (2.4 + rnd() * 3.4).toFixed(2);
    parts.push(`<circle class="nyq-star" cx="${x}" cy="${y}" r="${r}" style="--d:${d}s;--t:${t}s"/>`);
  }
  for (let i = 0; i < 7; i++) {
    const x = 40 + rnd() * 1360;
    const y = 20 + rnd() * 280;
    const s = 3.4 + rnd() * 3.6;
    const d = (rnd() * 3).toFixed(2);
    const t = (3 + rnd() * 2.4).toFixed(2);
    const k = 1.1;
    parts.push(
      `<path class="nyq-star nyq-star--spark" d="M${f(x)} ${f(y - s)} L${f(x + k)} ${f(y - k)} L${f(x + s)} ${f(y)} L${f(x + k)} ${f(y + k)} L${f(x)} ${f(y + s)} L${f(x - k)} ${f(y + k)} L${f(x - s)} ${f(y)} L${f(x - k)} ${f(y - k)} Z" style="--d:${d}s;--t:${t}s"/>`,
    );
  }
  return `<svg class="nyq-scene__stars" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">${parts.join('')}</svg>`;
}

function pine(x: number, base: number, w: number, h: number): string {
  const tiers = 3;
  let d = '';
  for (let t = 0; t < tiers; t++) {
    const top = base - h + (h / tiers) * t * 0.72;
    const bottom = base - h + (h / tiers) * (t + 1) * 1.04;
    const half = (w / 2) * (0.5 + 0.5 * ((t + 1) / tiers));
    d += `M${f(x - half)} ${f(bottom)} L${f(x)} ${f(top)} L${f(x + half)} ${f(bottom)} Z `;
  }
  return `<path d="${d.trim()}"/>`;
}

function forestGroup(seed: number, count: number, baseY: number, minH: number, maxH: number): string {
  const rnd = prng(seed);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = -30 + (i / (count - 1)) * 1500 + (rnd() - 0.5) * 44;
    const h = minH + rnd() * (maxH - minH);
    const w = h * (0.52 + rnd() * 0.14);
    out.push(pine(x, baseY + (rnd() - 0.5) * 10, w, h));
  }
  return out.join('');
}

function house(x: number, baseY: number, w: number, h: number, lit: string): string {
  const roofH = h * 0.55;
  const win = 5.4;
  return `<g class="nyq-house">
    <path d="M${f(x - w / 2 - 4)} ${f(baseY - h)} L${f(x)} ${f(baseY - h - roofH)} L${f(x + w / 2 + 4)} ${f(baseY - h)} Z" fill="currentColor"/>
    <rect x="${f(x - w / 2)}" y="${f(baseY - h)}" width="${f(w)}" height="${f(h)}" fill="currentColor"/>
    <rect class="${lit}" x="${f(x - w / 2 + 3.6)}" y="${f(baseY - h + 4)}" width="${win}" height="${f(win + 1.4)}" rx="1"/>
    <rect class="${lit}" x="${f(x + 1.6)}" y="${f(baseY - h + 4)}" width="${win}" height="${f(win + 1.4)}" rx="1"/>
  </g>`;
}

function forestSvg(): string {
  const far = forestGroup(777, 26, 236, 60, 118);
  const near = forestGroup(4242, 20, 252, 84, 150);
  const lights: string[] = [];
  const rnd = prng(99);
  for (let i = 0; i < 16; i++) {
    const x = 70 + rnd() * 1300;
    const y = 150 + rnd() * 54;
    lights.push(`<circle class="nyq-scene__light" cx="${f(x)}" cy="${f(y)}" r="${(1.4 + rnd() * 1.1).toFixed(1)}" style="--d:${(rnd() * 3).toFixed(2)}s"/>`);
  }
  return `<svg class="nyq-scene__forest" viewBox="0 0 1440 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <g class="nyq-forest nyq-forest--far">${far}</g>
    <g class="nyq-village">
      ${house(468, 214, 30, 20, 'nyq-house__win')}
      ${house(506, 218, 22, 16, 'nyq-house__win')}
      ${house(1046, 212, 34, 22, 'nyq-house__win')}
      ${lights.join('')}
    </g>
    <g class="nyq-forest nyq-forest--near">${near}</g>
  </svg>`;
}

function hillsSvg(): string {
  return `<svg class="nyq-scene__hills" viewBox="0 0 1440 260" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="nyq-hill-1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#bfe3ff" stop-opacity="0.14"/>
        <stop offset="1" stop-color="#8cc7f0" stop-opacity="0.02"/>
      </linearGradient>
      <linearGradient id="nyq-hill-2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ddf0ff" stop-opacity="0.18"/>
        <stop offset="1" stop-color="#8cc7f0" stop-opacity="0.03"/>
      </linearGradient>
    </defs>
    <path d="M0 150 C 210 96 380 128 560 106 C 760 82 900 136 1080 116 C 1240 98 1346 122 1440 108 L1440 260 L0 260 Z" fill="url(#nyq-hill-1)"/>
    <path d="M0 196 C 170 158 350 182 540 166 C 760 146 920 196 1120 178 C 1280 164 1380 182 1440 170 L1440 260 L0 260 Z" fill="url(#nyq-hill-2)"/>
  </svg>`;
}

/** Разметка сцены. Вставляется один раз в декоративный слой приложения. */
export function sceneHtml(): string {
  const stars = starsSvg();
  const hills = hillsSvg();
  const forest = forestSvg();
  return `<div class="nyq-scene" aria-hidden="true">
    <div class="nyq-scene__aurora"></div>
    ${stars}
    <div class="nyq-scene__moon"></div>
    ${hills}
    ${forest}
    <div class="nyq-scene__drift"></div>
    <div class="nyq-scene__knit nyq-scene__knit--top"></div>
    <div class="nyq-scene__knit nyq-scene__knit--bottom"></div>
    <div class="nyq-scene__grain"></div>
    <div class="nyq-scene__vignette"></div>
  </div>`;
}
