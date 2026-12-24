import './styles/tokens.css';
import './styles/base.css';
import './styles/animations.css';
import './styles/screens.css';
import { sounds } from './core/sounds';
import { startSnow } from './core/snow';
import { mountAdmin } from './screens/admin';
import { mountHome } from './screens/home';
import { mountHost } from './screens/host';
import { mountPlayer } from './screens/player';
import { mountSolo } from './screens/solo';

type ScreenMount = (root: HTMLElement, params: URLSearchParams) => (() => void) | void;

const app = document.getElementById('app');
if (!app) throw new Error('Не найден контейнер #app');

app.innerHTML = `
  <div class="nyq-decor" aria-hidden="true">
    <div class="nyq-decor__photo nyq-decor__photo--hero"></div>
    <div class="nyq-decor__photo nyq-decor__photo--scene"></div>
    <div class="nyq-decor__shade"></div>
    <div class="nyq-decor__vignette"></div>
    <canvas class="nyq-decor__snow" id="snow"></canvas>
  </div>
  <button class="nyq-mute" id="mute" type="button" aria-label="Звук" aria-pressed="false">
    <span class="nyq-mute__icon" aria-hidden="true">🔊</span>
  </button>
  <main class="nyq-screen" id="screen"></main>
`;

const screen = document.getElementById('screen') as HTMLElement;
const snowCanvas = document.getElementById('snow') as HTMLCanvasElement;
const stopSnow = startSnow(snowCanvas);

const muteBtn = document.getElementById('mute') as HTMLButtonElement;
function syncMute(): void {
  muteBtn.setAttribute('aria-pressed', String(sounds.muted));
  muteBtn.setAttribute('aria-label', sounds.muted ? 'Включить звук' : 'Выключить звук');
  const icon = muteBtn.querySelector<HTMLElement>('.nyq-mute__icon');
  if (icon) icon.textContent = sounds.muted ? '🔇' : '🔊';
  muteBtn.classList.toggle('is-muted', sounds.muted);
}
muteBtn.addEventListener('click', () => {
  sounds.unlock();
  sounds.setMuted(!sounds.muted);
  syncMute();
});
document.addEventListener('pointerdown', () => sounds.unlock(), { once: true });
syncMute();

const routes: Record<string, ScreenMount> = {
  '': mountHome,
  host: mountHost,
  play: mountPlayer,
  solo: mountSolo,
  admin: mountAdmin,
};

let cleanup: void | (() => void);

function parseHash(): { name: string; params: URLSearchParams } {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = raw.split('?');
  const name = (pathPart.split('/')[0] ?? '').toLowerCase();
  return { name, params: new URLSearchParams(query) };
}

function renderRoute(): void {
  if (typeof cleanup === 'function') {
    try {
      cleanup();
    } catch (error) {
      console.error('Ошибка при завершении экрана', error);
    }
  }
  cleanup = undefined;
  const { name, params } = parseHash();
  const route = routes[name] ? name : '';
  const mount = routes[route] ?? mountHome;
  document.body.dataset.route = route || 'home';
  screen.className = `nyq-screen nyq-screen--${route || 'home'}`;
  screen.innerHTML = '';
  cleanup = mount(screen, params) ?? undefined;
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', renderRoute);
window.addEventListener('pagehide', () => stopSnow());
renderRoute();
