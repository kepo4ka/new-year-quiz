const BULB_COLORS = ['#d9543f', '#f2c14e', '#3fa37a', '#fff8ea', '#e0a72e', '#c0392b'];

/** Гирлянда-провисание с лампочками: SVG-строка для декора сайта. */
export function garlandSvg(segments = 5): string {
  const width = 1200;
  const top = 16;
  const dip = 64;
  const segWidth = width / segments;
  let wire = `M0 ${top}`;
  const bulbs: string[] = [];

  for (let s = 0; s < segments; s++) {
    const x0 = s * segWidth;
    const cx = x0 + segWidth / 2;
    const x1 = x0 + segWidth;
    wire += ` Q ${cx} ${top + dip} ${x1} ${top}`;
    [0.25, 0.5, 0.75].forEach((t, k) => {
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const y = mt * mt * top + 2 * mt * t * (top + dip) + t * t * top;
      const color = BULB_COLORS[(s * 3 + k) % BULB_COLORS.length];
      const delay = ((s * 3 + k) * 0.23).toFixed(2);
      bulbs.push(
        `<g class="nyq-garland__bulb" style="animation-delay:${delay}s">` +
          `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + 8).toFixed(1)}" stroke="#2a1a10" stroke-width="3"/>` +
          `<ellipse cx="${x.toFixed(1)}" cy="${(y + 16).toFixed(1)}" rx="7" ry="9" fill="${color}"/>` +
          `<circle cx="${x.toFixed(1)}" cy="${(y + 16).toFixed(1)}" r="14" fill="${color}" opacity="0.22"/>` +
          `</g>`,
      );
    });
  }

  return (
    `<svg class="nyq-garland" viewBox="0 0 ${width} ${top + dip + 34}" preserveAspectRatio="none" aria-hidden="true" focusable="false">` +
    `<path d="${wire}" fill="none" stroke="#2a1a10" stroke-width="4" stroke-linecap="round"/>` +
    bulbs.join('') +
    `</svg>`
  );
}
