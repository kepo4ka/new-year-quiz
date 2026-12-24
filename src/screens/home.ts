const ORNAMENTS: Array<[number, number, string, number]> = [
  [160, 108, '#d9543f', 0],
  [131, 141, '#f2c14e', 0.3],
  [190, 140, '#fff8ea', 0.6],
  [160, 170, '#f2c14e', 0.15],
  [115, 220, '#d9543f', 0.45],
  [163, 205, '#fff8ea', 0.75],
  [207, 224, '#f2c14e', 0.9],
  [96, 292, '#fff8ea', 0.2],
  [160, 252, '#d9543f', 0.55],
  [226, 296, '#f2c14e', 0.35],
  [128, 306, '#fff8ea', 0.7],
  [190, 326, '#d9543f', 0.05],
  [160, 344, '#f2c14e', 0.5],
  [78, 332, '#d9543f', 0.85],
  [244, 330, '#fff8ea', 0.4],
];

function treeSvg(): string {
  const bulbs = ORNAMENTS.map(
    ([cx, cy, fill, delay]) =>
      `<circle class="nyq-tree__bulb" cx="${cx}" cy="${cy}" r="9" fill="${fill}" style="animation-delay:${delay}s"/>`,
  ).join('');
  return `<svg class="nyq-tree" viewBox="0 0 320 440" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="nyq-tree-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#23805f"/>
        <stop offset="1" stop-color="#0d3527"/>
      </linearGradient>
    </defs>
    <rect x="140" y="356" width="40" height="62" rx="10" fill="#3b2417"/>
    <rect x="110" y="406" width="100" height="22" rx="11" fill="#3b2417"/>
    <path d="M160 64 L230 168 H90 Z" fill="url(#nyq-tree-g)"/>
    <path d="M160 130 L250 248 H70 Z" fill="url(#nyq-tree-g)"/>
    <path d="M160 206 L274 354 H46 Z" fill="url(#nyq-tree-g)"/>
    ${bulbs}
    <path class="nyq-tree__star" d="M160 6 l8 20 21 2 -16 14 5 21 -18 -11 -18 11 5 -21 -16 -14 21 -2 z" fill="#f2c14e"/>
  </svg>`;
}

export function mountHome(root: HTMLElement): void {
  root.innerHTML = `<section class="nyq-home">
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
      ${treeSvg()}
    </div>
    <nav class="nyq-home__links" aria-label="Дополнительно">
      <a class="nyq-link" href="#/solo">Соло-прогон</a>
      <span class="nyq-home__dot" aria-hidden="true">·</span>
      <a class="nyq-link" href="#/admin">Админка вопросов</a>
    </nav>
  </section>`;
}
