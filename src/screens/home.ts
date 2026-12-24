const STAR = `<svg class="nyq-star-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 1.5l2.5 7.2 7.5.4-6 4.6 2 7.3-6-4.3-6 4.3 2-7.3-6-4.6 7.5-.4z" fill="currentColor"/></svg>`;
const FLAKE = `<svg class="nyq-home__logo-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M12 5l-2.4-2M12 5l2.4-2M12 19l-2.4 2M12 19l2.4 2M5.5 9.2l-3-.4M5.5 9.2l.8-2.9M18.5 14.8l3 .4M18.5 14.8l-.8 2.9M5.5 14.8l-3 .4M5.5 14.8l.8 2.9M18.5 9.2l3-.4M18.5 9.2l-.8-2.9"/></g></svg>`;

export function mountHome(root: HTMLElement): void {
  root.innerHTML = `<section class="nyq-home">
    <header class="nyq-home__top">
      <span class="nyq-home__logo">${FLAKE} Новогодний квиз</span>
    </header>

    <div class="nyq-home__center">
      <p class="nyq-home__kicker">${STAR}<span>30 вопросов · до 40 гостей</span>${STAR}</p>
      <h1 class="nyq-home__title">
        <span class="nyq-home__title-main">Новогодний квиз,</span>
        <span class="nyq-home__title-sub">или Кто быстрее нажмёт!</span>
      </h1>
      <p class="nyq-home__lead">Большой экран показывает вопрос, телефоны гостей превращаются в пульты. Очки за скорость, финал с подиумом и фейерверком.</p>
      <div class="nyq-home__actions">
        <a class="nyq-btn nyq-btn--primary nyq-btn--xl nyq-home__cta" href="#/host">Создать комнату</a>
        <a class="nyq-btn nyq-btn--ghost nyq-btn--xl nyq-home__cta" href="#/play">Войти по коду</a>
      </div>
      <ul class="nyq-home__meta">
        <li>🎬 фото, видео и музыка</li>
        <li>⚡ очки за скорость</li>
        <li>📱 вход по QR</li>
      </ul>
    </div>

    <nav class="nyq-home__links" aria-label="Дополнительно">
      <a class="nyq-link" href="#/solo">Соло-прогон</a>
      <span class="nyq-home__dot" aria-hidden="true">·</span>
      <a class="nyq-link" href="#/admin">Админка вопросов</a>
    </nav>
  </section>`;
}
