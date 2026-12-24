/** Гирлянда: провисающие провода, патроны, стеклянные лампочки с бликом и ореолом, бегущая волна света. */

const BULB_COLORS: Array<{ glass: string; halo: string; id: string }> = [
  { glass: '#e2604a', halo: '#ff9a7d', id: 'nyq-glow-red' },
  { glass: '#f2c14e', halo: '#ffe9a8', id: 'nyq-glow-gold' },
  { glass: '#4fb886', halo: '#a8f0cc', id: 'nyq-glow-green' },
  { glass: '#fff8ea', halo: '#ffffff', id: 'nyq-glow-cream' },
];

export function garlandSvg(segments = 5): string {
  const width = 1200;
  const top = 8;
  const dip = 62;
  const segWidth = width / segments;
  let wire = `M0 ${top}`;
  const bulbs: string[] = [];
  const stars: string[] = [];
  let index = 0;

  for (let s = 0; s < segments; s++) {
    const x0 = s * segWidth;
    const cx = x0 + segWidth / 2;
    const x1 = x0 + segWidth;
    wire += ` Q ${cx} ${top + dip} ${x1} ${top}`;

    [0.22, 0.5, 0.78].forEach((t) => {
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const y = mt * mt * top + 2 * mt * t * (top + dip) + t * t * top;
      const color = BULB_COLORS[index % BULB_COLORS.length];
      const delay = (index * 0.17).toFixed(2);
      const cy = y + 19;
      bulbs.push(
        `<g class="nyq-bulb" style="--d:${delay}s">` +
          `<circle class="nyq-bulb__halo" cx="${x.toFixed(1)}" cy="${cy.toFixed(1)}" r="24" fill="url(#${color.id})"/>` +
          `<rect x="${(x - 3.4).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="6.8" height="8" rx="1.8" fill="#1c0f09"/>` +
          `<ellipse class="nyq-bulb__glass" cx="${x.toFixed(1)}" cy="${cy.toFixed(1)}" rx="7.2" ry="9.4" fill="${color.glass}"/>` +
          `<ellipse cx="${(x - 2.2).toFixed(1)}" cy="${(cy - 3).toFixed(1)}" rx="2" ry="2.8" fill="#fff" opacity="0.6"/>` +
          `</g>`,
      );
      index += 1;
    });
  }

  // звёздочки на узлах провода
  for (let s = 1; s < segments; s++) {
    const x = s * segWidth;
    const y = top + 2;
    const k = 1.2;
    stars.push(
      `<path class="nyq-garland-star" d="M${x} ${y - 6} L${x + k} ${y - k} L${x + 6} ${y} L${x + k} ${y + k} L${x} ${y + 6} L${x - k} ${y + k} L${x - 6} ${y} L${x - k} ${y - k} Z" style="--d:${(s * 0.4).toFixed(2)}s"/>`,
    );
  }

  const defs = BULB_COLORS.map(
    (c) =>
      `<radialGradient id="${c.id}" cx="50%" cy="50%" r="50%">` +
      `<stop offset="0" stop-color="${c.halo}" stop-opacity="0.8"/>` +
      `<stop offset="0.42" stop-color="${c.glass}" stop-opacity="0.28"/>` +
      `<stop offset="1" stop-color="${c.glass}" stop-opacity="0"/>` +
      `</radialGradient>`,
  ).join('');

  return (
    `<svg class="nyq-garland" viewBox="0 0 ${width} ${top + dip + 44}" preserveAspectRatio="none" aria-hidden="true" focusable="false">` +
    `<defs>${defs}</defs>` +
    `<path d="${wire}" fill="none" stroke="#1c0f09" stroke-width="4.5" stroke-linecap="round" opacity="0.9"/>` +
    `<path d="${wire}" fill="none" stroke="#7c1a13" stroke-width="1.4" stroke-linecap="round" transform="translate(0 -1.6)"/>` +
    bulbs.join('') +
    stars.join('') +
    `</svg>`
  );
}
