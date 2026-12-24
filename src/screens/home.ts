const ORNAMENTS: Array<[number, number, string, number]> = [
  [160, 108, '#e2604a', 0],
  [131, 141, '#f2c14e', 0.3],
  [190, 140, '#fff8ea', 0.6],
  [160, 170, '#f2c14e', 0.15],
  [115, 220, '#e2604a', 0.45],
  [163, 205, '#fff8ea', 0.75],
  [207, 224, '#f2c14e', 0.9],
  [96, 292, '#fff8ea', 0.2],
  [160, 252, '#e2604a', 0.55],
  [226, 296, '#f2c14e', 0.35],
  [128, 306, '#fff8ea', 0.7],
  [190, 326, '#e2604a', 0.05],
  [160, 344, '#f2c14e', 0.5],
  [78, 332, '#e2604a', 0.85],
  [244, 330, '#fff8ea', 0.4],
];

function treeSvg(): string {
  const bulbs = ORNAMENTS.map(
    ([cx, cy, fill, delay]) =>
      `<g style="--d:${delay}s"><circle class="nyq-tree__bulb" cx="${cx}" cy="${cy}" r="9" fill="${fill}"/><circle cx="${cx - 3}" cy="${cy - 3}" r="2.4" fill="#fff" opacity="0.55"/></g>`,
  ).join('');

  const snowEnds = [
    [90, 165, 16, 5],
    [230, 165, 16, 5],
    [70, 245, 20, 6],
    [250, 245, 20, 6],
    [46, 351, 24, 7],
    [274, 351, 24, 7],
  ]
    .map(([cx, cy, rx, ry]) => `<ellipse class="nyq-tree__snow" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#eaf6ff" opacity="0.55"/>`)
    .join('');

  return `<svg class="nyq-tree" viewBox="0 0 320 460" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="nyq-tree-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2a8a63"/>
        <stop offset="1" stop-color="#0b3626"/>
      </linearGradient>
      <radialGradient id="nyq-tree-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="#ffe9a8" stop-opacity="0.5"/>
        <stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="160" cy="34" r="64" fill="url(#nyq-tree-glow)"/>
    <g class="nyq-tree__rays" stroke="#ffd97a" stroke-width="2.4" stroke-linecap="round">
      <path d="M160 6 v56 M132 20 l56 28 M188 20 l-56 28"/>
    </g>
    <ellipse cx="160" cy="436" rx="112" ry="16" fill="#cfe9ff" opacity="0.12"/>
    <ellipse cx="160" cy="432" rx="74" ry="10" fill="#eaf6ff" opacity="0.1"/>
    <rect x="140" y="356" width="40" height="62" rx="10" fill="#3b2417"/>
    <rect x="110" y="406" width="100" height="22" rx="11" fill="#2a1810"/>
    <path d="M160 64 L230 168 H90 Z" fill="url(#nyq-tree-g)"/>
    <path d="M160 130 L250 248 H70 Z" fill="url(#nyq-tree-g)"/>
    <path d="M160 206 L274 354 H46 Z" fill="url(#nyq-tree-g)"/>
    ${snowEnds}
    <path class="nyq-tree__snow" d="M142 86 Q160 60 178 86 Q168 79 160 86 Q151 79 142 86 Z" fill="#eaf6ff" opacity="0.85"/>
    ${bulbs}
    <path class="nyq-tree__star" d="M160 6 l8 20 21 2 -16 14 5 21 -18 -11 -18 11 5 -21 -16 -14 21 -2 z" fill="#f2c14e"/>
  </svg>`;
}

function baubleSvg(): string {
  return `<div class="nyq-bauble" aria-hidden="true">
    <span class="nyq-bauble__thread"></span>
    <svg class="nyq-bauble__ball" viewBox="0 0 80 112" focusable="false">
      <defs>
        <radialGradient id="nyq-bauble-grad" cx="34%" cy="28%" r="78%">
          <stop offset="0" stop-color="#ff9a7d"/>
          <stop offset="0.45" stop-color="#d9543f"/>
          <stop offset="1" stop-color="#7c1a13"/>
        </radialGradient>
      </defs>
      <circle cx="40" cy="9" r="5" fill="none" stroke="#c08a1e" stroke-width="3"/>
      <rect x="30" y="12" width="20" height="12" rx="3" fill="#c08a1e"/>
      <rect x="33" y="22" width="14" height="6" rx="2" fill="#a06f18"/>
      <circle cx="40" cy="66" r="38" fill="url(#nyq-bauble-grad)"/>
      <ellipse cx="27" cy="48" rx="8" ry="12" fill="#fff" opacity="0.34" transform="rotate(-24 27 48)"/>
      <g stroke="#fff8ea" stroke-width="2" stroke-linecap="round" opacity="0.68">
        <path d="M40 52 v28 M27.8 59 l24.4 14 M27.8 73 l24.4 -14"/>
      </g>
      <path d="M12 76 a30 30 0 0 0 56 0" fill="none" stroke="#ffd97a" stroke-width="2.4" opacity="0.5"/>
    </svg>
  </div>`;
}

function flakeSvg(): string {
  return `<svg class="nyq-home__flake" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
      <path d="M24 4v40M6.7 14l34.6 20M6.7 34l34.6-20"/>
      <path d="M24 9l-4.5 -3.5M24 9l4.5 -3.5M24 39l-4.5 3.5M24 39l4.5 3.5M11 19l-5 -1M11 19l-1 -5M37 29l5 1M37 29l1 5M11 29l-5 1M11 29l-1 5M37 19l5 -1M37 19l1 -5"/>
    </g>
  </svg>`;
}

export function mountHome(root: HTMLElement): void {
  root.innerHTML = `<section class="nyq-home">
    ${baubleSvg()}
    <div class="nyq-home__hero">
      <p class="nyq-kicker">Уютный ретро-квиз · 30 вопросов</p>
      <h1 class="nyq-home__title">Новогодний<br><span class="nyq-home__title-accent">квиз</span></h1>
      <p class="nyq-home__lead">Большой экран показывает вопрос, телефоны гостей превращаются в пульты. Кто быстрее нажмёт — тот и с подарком.</p>
      <div class="nyq-home__actions">
        <a class="nyq-btn nyq-btn--primary nyq-btn--xl nyq-home__cta" href="#/host">
          <span class="nyq-home__cta-title">Я ведущий</span>
          <span class="nyq-home__cta-sub">создать комнату и показать QR</span>
        </a>
        <a class="nyq-btn nyq-btn--gold nyq-btn--xl nyq-home__cta" href="#/play">
          <span class="nyq-home__cta-title">Я игрок</span>
          <span class="nyq-home__cta-sub">войти по коду или QR</span>
        </a>
      </div>
      <ul class="nyq-home__meta">
        <li>🎅 до 40 гостей</li>
        <li>🎬 фото, видео, музыка</li>
        <li>⚡ очки за скорость</li>
      </ul>
    </div>
    <div class="nyq-home__aside">
      ${flakeSvg()}
      ${treeSvg()}
    </div>
    <nav class="nyq-home__links" aria-label="Дополнительно">
      <a class="nyq-link" href="#/solo">Соло-прогон</a>
      <span class="nyq-home__dot" aria-hidden="true">·</span>
      <a class="nyq-link" href="#/admin">Админка вопросов</a>
    </nav>
  </section>`;
}
