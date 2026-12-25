import { loadBank, playableQuestions } from '../core/bank';
import { burstAt, celebrate, fireworks, sideCannons, starBurst } from '../core/confetti';
import { pointsFor, rankPlayers } from '../core/scoring';
import { shuffleQuestion, toPublicQuestion } from '../core/questions';
import { makeRoomCode } from '../core/room-code';
import { sounds } from '../core/sounds';
import type {
  AnswerMsg,
  Bank,
  JoinMsg,
  LeaderboardMsg,
  LobbyMsg,
  PlayerInfo,
  PodiumMsg,
  Question,
  RevealMsg,
  ScoreRow,
  StateMsg,
  SyncMsg,
  TickMsg,
} from '../core/types';
import { createRoomChannel, isRealtimeConfigured, resetRealtimeSocket, type RoomIdentity, type RoomTransport } from '../net/realtime';
import { clamp, esc, fmtScore, onClickAction, plural, qs } from '../ui/dom';
import { mediaHtml } from '../ui/media';
import { joinLink, qrSvg } from '../ui/qr';
import { shapeSvg } from '../ui/shapes';

const MAX_PLAYERS = 40;
const COUNTDOWN_MS = 2400;
const RING_C = 2 * Math.PI * 42;
/** Автопереход: раскрытие -> табло -> следующий вопрос. Кнопки остаются для досрочного перехода. */
const AUTO_REVEAL_MS = 8000;
const AUTO_BOARD_MS = 7000;
/** Тик «связь жива»: как часто шлём и сколько ждём подтверждения сервера. */
const TICK_MS = 4000;
const TICK_ACK_MS = 2500;

type HostPhase = 'setup' | 'lobby' | 'countdown' | 'question' | 'reveal' | 'leaderboard' | 'podium' | 'error';

export function mountHost(root: HTMLElement): () => void {
  const state = {
    phase: 'setup' as HostPhase,
    code: '',
    channel: null as RoomTransport | null,
    bank: null as Bank | null,
    questions: [] as Question[],
    index: 0,
    players: new Map<string, PlayerInfo>(),
    answers: new Map<string, { option: number; elapsed: number }>(),
    deltas: new Map<string, number>(),
    endsAt: 0,
    questionStart: 0,
    shuffleOptions: true,
    raf: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
    tickAt: 99,
    scores: [] as ScoreRow[],
    prevRanks: new Map<string, number>(),
    prevScores: new Map<string, number>(),
    autoTimer: null as ReturnType<typeof setTimeout> | null,
    autoLabelTimer: null as number | null,
    countRaf: 0,
    seq: 0,
    tickTimer: null as number | null,
    tickBusy: false,
    reconnecting: false,
    stopCelebrate: null as null | (() => void),
    stopFireworks: null as null | (() => void),
    lobbySignature: '',
    seenIds: new Set<string>(),
    leaving: false,
  };

  /* ---------- утилиты ---------- */

  function clearTimers(): void {
    cancelAnimationFrame(state.raf);
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    clearAuto();
    if (state.countRaf) {
      cancelAnimationFrame(state.countRaf);
      state.countRaf = 0;
    }
  }

  function clearAuto(): void {
    if (state.autoTimer) {
      clearTimeout(state.autoTimer);
      state.autoTimer = null;
    }
    if (state.autoLabelTimer !== null) {
      window.clearInterval(state.autoLabelTimer);
      state.autoLabelTimer = null;
    }
  }

  /** Автопереход по таймеру: подпись с секундами и полоса прогресса; кнопка работает и раньше. */
  function scheduleAuto(ms: number, run: () => void): void {
    clearAuto();
    const startedAt = Date.now();
    state.autoTimer = setTimeout(() => {
      state.autoTimer = null;
      clearAuto();
      run();
    }, ms);
    const sync = () => {
      const el = root.querySelector<HTMLElement>('[data-auto-label]');
      if (el) el.textContent = String(Math.max(0, Math.ceil((ms - (Date.now() - startedAt)) / 1000)));
    };
    sync();
    state.autoLabelTimer = window.setInterval(sync, 200);
  }

  function stopFx(): void {
    state.stopCelebrate?.();
    state.stopFireworks?.();
    state.stopCelebrate = null;
    state.stopFireworks = null;
  }

  function send(event: string, payload: object, to?: string): void {
    state.channel?.send(event, to ? { ...payload, to } : payload);
  }

  function roster(): PlayerInfo[] {
    return [...state.players.values()];
  }

  function sendLobby(): void {
    const msg: LobbyMsg = {
      players: roster(),
      total: state.questions.length,
      title: state.bank?.meta.title ?? 'Новогодний квиз',
      code: state.code,
      phase: state.phase,
    };
    send('lobby', msg);
  }

  function topbar(): string {
    return `<header class="nyq-topbar">
      <a class="nyq-link" href="#/">← На главную</a>
      <span class="nyq-brand">🎄 Новогодний квиз</span>
    </header>`;
  }

  function onlinePlayers(): PlayerInfo[] {
    return roster().filter((p) => p.online !== false);
  }

  /* ---------- setup ---------- */

  async function renderSetup(): Promise<void> {
    clearTimers();
    state.phase = 'setup';
    root.innerHTML = `<section class="nyq-host nyq-host--setup">${topbar()}
      <div class="nyq-host__loading"><span class="nyq-spinner" aria-hidden="true"></span><p>Загружаем банк вопросов…</p></div>
    </section>`;

    const loaded = await loadBank();
    state.bank = loaded.bank;
    const playable = playableQuestions(loaded.bank);
    const mediaCount = playable.filter((q) => q.media.kind !== 'none').length;
    const minutes = Math.round(playable.reduce((sum, q) => sum + q.timeLimit, 0) / 60);
    const configured = isRealtimeConfigured();

    const box = qs<HTMLElement>('.nyq-host--setup', root);
    box.innerHTML = `${topbar()}
      <div class="nyq-card nyq-setup">
        <p class="nyq-kicker">Ведёт игру</p>
        <h1 class="nyq-setup__title">Хост-экран</h1>
        ${
          loaded.errors.length
            ? `<p class="nyq-note nyq-note--warn">${esc(loaded.errors[0])}</p>`
            : `<ul class="nyq-setup__facts">
                <li><b>${playable.length}</b><span>${plural(playable.length, 'вопрос', 'вопроса', 'вопросов')} в игре</span></li>
                <li><b>${mediaCount}</b><span>с фото, видео и звуком</span></li>
                <li><b>≈ ${minutes} мин</b><span>на партию</span></li>
              </ul>
              <p class="nyq-setup__source">Банк: ${loaded.source === 'draft' ? 'черновик из админки' : 'встроенный'} · ${esc(loaded.bank.meta.title)}</p>`
        }
        ${
          configured
            ? ''
            : `<div class="nyq-note nyq-note--warn">
                <b>Локальный режим.</b> Ключи Supabase не вписаны (<code>src/config.ts</code>), поэтому комната работает только между вкладками этого браузера — телефоны по QR не подключатся.
                Впишите Project URL и anon key и пересоберите сайт, чтобы играть с гостями.
              </div>`
        }
        <label class="nyq-check">
          <input type="checkbox" id="shuffle" ${state.shuffleOptions ? 'checked' : ''}>
          <span>Перемешивать варианты ответов</span>
        </label>
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="create" ${playable.length ? '' : 'disabled'}>Создать комнату →</button>
        <p class="nyq-setup__hint">${configured ? 'Игроки сканируют QR или вводят 6-значный код на телефоне.' : 'Без ключей: откройте вход во второй вкладке по коду или QR — удобно для репетиции.'}</p>
      </div>`;
  }

  /** Открыть (или переоткрыть) канал комнаты: подписка, обработчики, presence. */
  async function openChannel(): Promise<void> {
    const channel = createRoomChannel(state.code, { role: 'host' });
    state.channel = channel;
    channel.on<JoinMsg>('join', onJoin);
    channel.on<AnswerMsg>('answer', onAnswer);
    channel.on<SyncMsg>('sync', onSync);
    channel.onPresence(onPresence);
    let joined = false;
    channel.onStatus((status) => {
      if (status === 'joined') {
        if (joined) resync();
        joined = true;
      }
    });
    await channel.connect();
  }

  /**
   * Сторож связи: раз в 4 с шлём лёгкий тик с подтверждением.
   * Игроки по нему видят, что связь жива; если подтверждение не пришло — канал умер,
   * пересоздаём его и заново рассылаем текущую фазу.
   */
  function startTicker(): void {
    stopTicker();
    state.tickTimer = window.setInterval(() => {
      void tick();
    }, TICK_MS);
  }

  function stopTicker(): void {
    if (state.tickTimer !== null) {
      window.clearInterval(state.tickTimer);
      state.tickTimer = null;
    }
  }

  async function tick(): Promise<void> {
    if (state.tickBusy || state.reconnecting || !state.channel) return;
    if (state.phase === 'setup' || state.phase === 'error' || state.phase === 'podium') return;
    state.tickBusy = true;
    try {
      const ok = await state.channel.sendAck('tick', { seq: state.seq, ts: Date.now() } satisfies TickMsg, TICK_ACK_MS);
      if (!ok) await hardReconnect();
    } finally {
      state.tickBusy = false;
    }
  }

  /** Пересоздать канал с нуля: старый мог «залипнуть» в joined, не получая и не отправляя сообщения. */
  async function hardReconnect(): Promise<void> {
    if (state.reconnecting || !state.code) return;
    state.reconnecting = true;
    try {
      state.channel?.leave();
      state.channel = null;
      await resetRealtimeSocket();
      await openChannel();
      resync();
    } catch {
      /* не вышло — следующая попытка по тику */
    } finally {
      state.reconnecting = false;
    }
  }

  async function createRoom(): Promise<void> {
    if (!state.bank) return;
    clearTimers();
    stopTicker();
    const playable = playableQuestions(state.bank);
    state.questions = playable.map((q) => (state.shuffleOptions ? shuffleQuestion(q) : q));
    state.code = makeRoomCode();
    state.players.clear();
    state.seenIds.clear();
    state.lobbySignature = '';

    root.innerHTML = `<section class="nyq-host nyq-host--setup">${topbar()}
      <div class="nyq-host__loading"><span class="nyq-spinner" aria-hidden="true"></span><p>Создаём комнату ${esc(state.code)}…</p></div>
    </section>`;

    try {
      await openChannel();
    } catch (error) {
      renderError(error instanceof Error ? error.message : 'Не удалось создать комнату');
      return;
    }
    state.phase = 'lobby';
    sounds.unlock();
    sounds.join();
    renderLobby();
    startTicker();
  }

  function renderError(message: string): void {
    clearTimers();
    stopTicker();
    state.phase = 'error';
    root.innerHTML = `<section class="nyq-host nyq-host--error">${topbar()}
      <div class="nyq-card nyq-setup">
        <p class="nyq-kicker">Ой</p>
        <h1 class="nyq-setup__title">Комната не открылась</h1>
        <p class="nyq-note nyq-note--warn">${esc(message)}</p>
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="reset">Попробовать снова</button>
      </div>
    </section>`;
  }

  /** Рассылка текущей фазы (всем или одному игроку) с номером фазы seq. */
  function sendCurrentPhaseTo(to?: string): void {
    const total = state.questions.length;
    const seq = state.seq;
    if (state.phase === 'countdown') {
      send('state', { phase: 'countdown', index: state.index, total, endsAt: state.endsAt, seq } satisfies StateMsg, to);
    } else if (state.phase === 'question') {
      const q = state.questions[state.index];
      if (q) {
        send('state', { phase: 'question', index: state.index, total, question: toPublicQuestion(q), endsAt: state.endsAt, seq } satisfies StateMsg, to);
      }
    } else if (state.phase === 'reveal') {
      const q = state.questions[state.index];
      if (q) {
        const payload: RevealMsg = {
          index: state.index,
          correct: q.correct,
          correctText: q.options[q.correct] ?? '',
          explanation: q.explanation ?? '',
          counts: q.options.map(() => 0),
          scores: state.scores,
          mediaCredit: q.media.credit ?? '',
          seq,
        };
        send('reveal', payload, to);
      }
    } else if (state.phase === 'leaderboard') {
      send('leaderboard', { index: state.index, total, scores: state.scores, seq } satisfies LeaderboardMsg, to);
    } else if (state.phase === 'podium') {
      send('podium', { scores: state.scores, seq } satisfies PodiumMsg, to);
    }
  }

  function resync(): void {
    if (!state.channel) return;
    sendLobby();
    sendCurrentPhaseTo();
  }

  /** Адресное лобби: не шлём broadcast всем игрокам на каждый sync. */
  function sendLobbyTo(playerId: string): void {
    const msg: LobbyMsg = {
      players: roster(),
      total: state.questions.length,
      title: state.bank?.meta.title ?? 'Новогодний квиз',
      code: state.code,
      phase: state.phase,
      to: playerId,
    };
    send('lobby', msg);
  }

  /** Игрок просит синхронизацию (потерял событие: свернул вкладку, моргнула сеть). */
  function onSync(msg: SyncMsg): void {
    if (!msg || typeof msg.id !== 'string') return;
    const player = state.players.get(msg.id);
    if (!player) {
      // ведущий не знает такого id (например, перезагрузился) — принимаем как обычный вход
      onJoin({ id: msg.id, nickname: (msg.nickname ?? '').trim().slice(0, 16), avatar: msg.avatar ?? '❄️' });
      return;
    }
    player.online = true;
    resyncTo(player.id);
  }

  /* ---------- лобби ---------- */

  function playersListHtml(): string {
    if (state.players.size === 0) {
      return `<li class="nyq-players__empty">Пока никого. Покажите гостям QR-код или код комнаты.</li>`;
    }
    return roster()
      .map((p) => {
        const isNew = !state.seenIds.has(p.id);
        return `<li class="nyq-player-tile${isNew ? ' is-new' : ''}${p.online === false ? ' is-offline' : ''}">
          <span class="nyq-player-tile__avatar" aria-hidden="true">${esc(p.avatar)}</span>
          <span class="nyq-player-tile__name">${esc(p.nickname)}</span>
        </li>`;
      })
      .join('');
  }

  function renderLobby(): void {
    clearTimers();
    state.phase = 'lobby';
    const link = joinLink(state.code);
    const codeHtml = state.code
      .split('')
      .map((d, i) => `<span style="--i:${i}">${d}</span>`)
      .join('');
    root.innerHTML = `<section class="nyq-host nyq-host--lobby">
      ${topbar()}
      <div class="nyq-lobby">
        <div class="nyq-lobby__join nyq-card">
          <p class="nyq-kicker">Подключайтесь</p>
          <h2 class="nyq-lobby__label">Код комнаты</h2>
          <p class="nyq-lobby__code" aria-label="Код комнаты ${state.code}">${codeHtml}</p>
          <div class="nyq-lobby__qr">${qrSvg(link, 6, 2)}</div>
          <p class="nyq-lobby__hint">Наведите камеру телефона на QR или введите код на этом же сайте</p>
          <button class="nyq-btn nyq-btn--ghost" data-action="copy-link">Скопировать ссылку на вход</button>
        </div>
        <div class="nyq-lobby__players">
          <div class="nyq-lobby__head">
            <h3 class="nyq-lobby__title">Игроки <span class="nyq-lobby__count" id="lobby-count">${state.players.size}</span></h3>
            <span class="nyq-muted">до ${MAX_PLAYERS} гостей</span>
          </div>
          <ul class="nyq-players" id="lobby-players">${playersListHtml()}</ul>
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl${state.players.size ? ' nyq-btn--ready' : ''}" data-action="start" id="start-btn" ${state.players.size ? '' : 'disabled'}>Начать игру →</button>
        </div>
      </div>
    </section>`;
    // запоминаем, кого уже показали: новые плитки получат анимацию появления
    const seen = new Set(state.players.keys());
    state.seenIds = seen;
  }

  function updateLobbyPlayers(): void {
    if (state.phase === 'lobby') {
      const signature = roster()
        .map((p) => `${p.id}:${p.nickname}:${p.avatar}:${p.online !== false ? 1 : 0}`)
        .join('|');
      if (signature === state.lobbySignature) return;
      state.lobbySignature = signature;
      const list = root.querySelector<HTMLElement>('#lobby-players');
      if (list) list.innerHTML = playersListHtml();
      const count = root.querySelector<HTMLElement>('#lobby-count');
      if (count) count.textContent = String(state.players.size);
      const start = root.querySelector<HTMLButtonElement>('#start-btn');
      if (start) {
        start.disabled = state.players.size === 0;
        start.classList.toggle('nyq-btn--ready', state.players.size > 0);
      }
      const seen = new Set(state.players.keys());
      state.seenIds = seen;
    }
  }

  function onJoin(msg: JoinMsg): void {
    if (!msg || typeof msg.id !== 'string' || typeof msg.nickname !== 'string') return;
    const nickname = msg.nickname.trim().slice(0, 16);
    if (!nickname) return;
    const avatar = (msg.avatar || '❄️').slice(0, 4);

    let player = state.players.get(msg.id);
    if (!player) {
      // повторный вход с тем же ником возвращает очки (например, после перезагрузки телефона)
      const byNick = roster().find((p) => p.nickname.toLowerCase() === nickname.toLowerCase());
      if (byNick) {
        state.players.delete(byNick.id);
        player = { ...byNick, id: msg.id, nickname, avatar };
      } else {
        if (state.players.size >= MAX_PLAYERS) return;
        player = { id: msg.id, nickname, avatar, score: 0, online: true };
        sounds.join();
      }
    }
    player.online = true;
    player.nickname = nickname;
    player.avatar = avatar;
    state.players.set(player.id, player);

    sendLobby();
    updateLobbyPlayers();

    // догоняем опоздавшего текущим состоянием
    if (state.phase === 'question' || state.phase === 'countdown') {
      resyncTo(player.id);
    } else if (state.phase === 'reveal') {
      resyncTo(player.id);
    } else if (state.phase === 'leaderboard' || state.phase === 'podium') {
      resyncTo(player.id);
    }
  }

  function resyncTo(playerId: string): void {
    sendLobbyTo(playerId);
    sendCurrentPhaseTo(playerId);
  }

  function onPresence(metas: RoomIdentity[]): void {
    const online = new Set(metas.filter((m) => m.role === 'player' && m.id).map((m) => m.id as string));
    let changed = false;
    for (const p of state.players.values()) {
      const isOnline = online.has(p.id);
      if ((p.online !== false) !== isOnline) {
        p.online = isOnline;
        changed = true;
      }
    }
    if (!changed) return;
    updateLobbyPlayers();
    if (state.phase === 'question') maybeFinishEarly();
  }

  /* ---------- вопрос ---------- */

  function hudHtml(answeredText: string): string {
    return `<header class="nyq-hud">
      <div class="nyq-hud__left">
        <span class="nyq-hud__counter">Вопрос <b>${state.index + 1}</b> из ${state.questions.length}</span>
        <span class="nyq-hud__answered" id="answered">${answeredText}</span>
      </div>
      <div class="nyq-timer" id="timer" role="timer">
        <svg class="nyq-timer__ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="nyq-timer__track" cx="50" cy="50" r="42"></circle>
          <circle class="nyq-timer__arc" cx="50" cy="50" r="42" transform="rotate(-90 50 50)"></circle>
        </svg>
        <span class="nyq-timer__num" id="timer-num">${Math.ceil((state.endsAt - Date.now()) / 1000)}</span>
      </div>
    </header>`;
  }

  function optionTileHtml(
    index: number,
    text: string,
    opts: { state?: 'correct' | 'dim' | 'none'; count?: number; max?: number } = {},
  ): string {
    const cls = ['nyq-option', `nyq-option--${index}`];
    if (opts.state === 'correct') cls.push('is-correct');
    if (opts.state === 'dim') cls.push('is-dim');
    const showMeter = opts.max !== undefined;
    const frac = showMeter && opts.max ? Math.min(1, (opts.count ?? 0) / opts.max) : 0;
    return `<div class="${cls.join(' ')}" data-answer="${index}" style="--i:${index}">
      <span class="nyq-option__shape">${shapeSvg(index, 'nyq-option__glyph')}</span>
      <span class="nyq-option__text">${esc(text)}</span>
      ${
        showMeter
          ? `<b class="nyq-option__count">${opts.count ?? 0}</b><span class="nyq-option__meter"><span class="nyq-option__bar" style="--w:${frac.toFixed(3)}"></span></span>`
          : ''
      }
    </div>`;
  }

  function mediaBlockHtml(q: Question): string {
    return mediaHtml(q.media, { autoplay: true });
  }

  function renderCountdown(): void {
    const endsAt = state.endsAt;
    root.innerHTML = `<section class="nyq-host nyq-host--countdown">
      <div class="nyq-countdown" id="countdown">
        <p class="nyq-countdown__label">Вопрос ${state.index + 1}</p>
        <span class="nyq-countdown__num" id="countdown-num">3</span>
        <p class="nyq-countdown__hint">Приготовьте телефоны</p>
      </div>
    </section>`;
    let last = -1;
    const tick = () => {
      if (state.phase !== 'countdown') return;
      const left = endsAt - Date.now();
      const num = clamp(Math.ceil(left / (COUNTDOWN_MS / 3)), 1, 3);
      const el = root.querySelector<HTMLElement>('#countdown-num');
      if (el && num !== last) {
        last = num;
        el.textContent = String(num);
        el.classList.remove('nyq-countdown__num--tick');
        void el.offsetWidth;
        el.classList.add('nyq-countdown__num--tick');
        sounds.countdown();
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  function renderQuestion(q: Question): void {
    root.innerHTML = `<section class="nyq-host nyq-host--question">
      ${hudHtml(answeredText())}
      <div class="nyq-stage" id="stage">
        <div class="nyq-stage__prompt-wrap">
          <h2 class="nyq-stage__prompt">${esc(q.prompt)}</h2>
          ${mediaBlockHtml(q)}
        </div>
        <div class="nyq-options nyq-options--${q.options.length}">
          ${q.options.map((opt, i) => optionTileHtml(i, opt)).join('')}
        </div>
      </div>
    </section>`;
  }

  function answeredText(): string {
    const total = onlinePlayers().length || state.players.size;
    const got = state.answers.size;
    if (total > 0 && got >= total) return 'Все ответили!';
    return `Ответило ${got} из ${total}`;
  }

  function updateTimerUi(remainingMs: number, limitMs: number): void {
    const frac = clamp(remainingMs / limitMs, 0, 1);
    const arc = root.querySelector<SVGCircleElement>('.nyq-timer__arc');
    if (arc) {
      arc.style.strokeDasharray = String(RING_C);
      arc.style.strokeDashoffset = String(RING_C * (1 - frac));
    }
    const num = root.querySelector<HTMLElement>('#timer-num');
    if (num) num.textContent = String(Math.ceil(remainingMs / 1000));
    const timer = root.querySelector<HTMLElement>('#timer');
    if (timer) timer.classList.toggle('is-low', remainingMs <= 5000);
  }

  function startTimerLoop(): void {
    const q = state.questions[state.index];
    const limitMs = q.timeLimit * 1000;
    state.tickAt = Math.ceil(q.timeLimit);
    const tick = () => {
      if (state.phase !== 'question') return;
      const remaining = state.endsAt - Date.now();
      updateTimerUi(Math.max(0, remaining), limitMs);
      const sec = Math.ceil(remaining / 1000);
      if (sec <= 5 && sec > 0 && sec < state.tickAt) {
        state.tickAt = sec;
        sounds.tick();
        const timer = root.querySelector<HTMLElement>('#timer');
        timer?.classList.remove('is-tick');
        if (timer) {
          void timer.offsetWidth;
          timer.classList.add('is-tick');
        }
      }
      if (remaining <= 0) {
        endQuestion();
        return;
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  function onAnswer(msg: AnswerMsg): void {
    if (state.phase !== 'question' || msg.index !== state.index) return;
    const player = state.players.get(msg.id);
    if (!player || state.answers.has(msg.id)) return;
    const q = state.questions[state.index];
    if (!q || !Number.isInteger(msg.option) || msg.option < 0 || msg.option >= q.options.length) return;
    const limitMs = q.timeLimit * 1000;
    const raw = Number.isFinite(msg.elapsed) ? Math.round(msg.elapsed) : limitMs;
    if (raw > limitMs + 350) return;
    const elapsed = Math.min(Math.max(0, raw), limitMs);
    state.answers.set(msg.id, { option: msg.option, elapsed });
    const counter = root.querySelector<HTMLElement>('#answered');
    if (counter) counter.textContent = answeredText();
    maybeFinishEarly();
  }

  function maybeFinishEarly(): void {
    if (state.phase !== 'question' || state.timer) return;
    const online = onlinePlayers();
    if (online.length === 0) return;
    if (online.every((p) => state.answers.has(p.id))) {
      state.timer = setTimeout(() => {
        state.timer = null;
        endQuestion();
      }, 450);
    }
  }

  function startCountdown(): void {
    clearTimers();
    state.phase = 'countdown';
    state.seq += 1;
    state.endsAt = Date.now() + COUNTDOWN_MS;
    const msg: StateMsg = { phase: 'countdown', index: state.index, total: state.questions.length, endsAt: state.endsAt, seq: state.seq };
    send('state', msg);
    renderCountdown();
    state.timer = setTimeout(() => {
      state.timer = null;
      startQuestion();
    }, COUNTDOWN_MS);
  }

  function startQuestion(): void {
    clearTimers();
    const q = state.questions[state.index];
    if (!q) return;
    state.phase = 'question';
    state.seq += 1;
    state.prevRanks.clear();
    state.prevScores.clear();
    for (const row of rankPlayers(roster())) {
      state.prevRanks.set(row.id, row.rank);
      state.prevScores.set(row.id, row.score);
    }
    state.answers.clear();
    state.deltas.clear();
    state.questionStart = Date.now();
    state.endsAt = state.questionStart + q.timeLimit * 1000;
    renderQuestion(q);
    send('state', {
      phase: 'question',
      index: state.index,
      total: state.questions.length,
      question: toPublicQuestion(q),
      endsAt: state.endsAt,
      seq: state.seq,
    } satisfies StateMsg);
    sounds.whoosh();
    startTimerLoop();
  }

  function endQuestion(): void {
    if (state.phase !== 'question') return;
    clearTimers();
    const q = state.questions[state.index];
    if (!q) return;
    const counts = q.options.map(() => 0);
    const deltas = new Map<string, number>();
    for (const [id, ans] of state.answers) {
      counts[ans.option] = (counts[ans.option] ?? 0) + 1;
      const player = state.players.get(id);
      if (!player) continue;
      if (ans.option === q.correct) {
        const pts = pointsFor(ans.elapsed, q.timeLimit * 1000);
        player.score += pts;
        deltas.set(id, pts);
      } else {
        deltas.set(id, 0);
      }
    }
    state.deltas = deltas;
    state.scores = rankPlayers(roster(), deltas);
    state.phase = 'reveal';
    state.seq += 1;
    renderReveal(q, counts);
    send('reveal', {
      index: state.index,
      correct: q.correct,
      correctText: q.options[q.correct] ?? '',
      explanation: q.explanation ?? '',
      counts,
      scores: state.scores,
      mediaCredit: q.media.credit ?? '',
      seq: state.seq,
    } satisfies RevealMsg);
    sounds.correct();
    burstAt(0.5, 0.35, 0.7);
    starBurst(0.5, 0.32, 1);
  }

  function renderReveal(q: Question, counts: number[]): void {
    const max = Math.max(1, ...counts);
    const got = counts.reduce((a, b) => a + b, 0);
    const total = state.players.size;
    const correctCount = counts[q.correct] ?? 0;
    root.innerHTML = `<section class="nyq-host nyq-host--question nyq-host--reveal">
      <header class="nyq-hud">
        <div class="nyq-hud__left">
          <span class="nyq-hud__counter">Вопрос <b>${state.index + 1}</b> из ${state.questions.length}</span>
          <span class="nyq-hud__answered">Верно: ${correctCount} из ${total}</span>
        </div>
        <div class="nyq-timer nyq-timer--done"><span class="nyq-timer__num">✓</span></div>
      </header>
      <div class="nyq-stage">
        <div class="nyq-stage__prompt-wrap">
          <h2 class="nyq-stage__prompt">${esc(q.prompt)}</h2>
          ${mediaBlockHtml(q)}
        </div>
        <div class="nyq-options nyq-options--${q.options.length}">
          ${q.options
            .map((opt, i) =>
              optionTileHtml(i, opt, {
                state: i === q.correct ? 'correct' : 'dim',
                count: counts[i] ?? 0,
                max,
              }),
            )
            .join('')}
        </div>
        <div class="nyq-revealbar">
          <div class="nyq-revealbar__text">
            <p class="nyq-revealbar__answer">Верный ответ: <b>${esc(q.options[q.correct])}</b></p>
            ${q.explanation ? `<p class="nyq-revealbar__explain">${esc(q.explanation)}</p>` : ''}
            ${q.media.credit ? `<p class="nyq-revealbar__credit">${esc(q.media.credit)}</p>` : ''}
            <p class="nyq-revealbar__stat">Ответили ${got} из ${total}</p>
          </div>
          <div class="nyq-next">
            <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="to-leaderboard">Табло →</button>
            <p class="nyq-next__hint">Автопереход через <b data-auto-label>${Math.ceil(AUTO_REVEAL_MS / 1000)}</b> с</p>
            <span class="nyq-next__track"><span class="nyq-next__fill" style="--auto-ms:${AUTO_REVEAL_MS}ms"></span></span>
          </div>
        </div>
      </div>
    </section>`;
    scheduleAuto(AUTO_REVEAL_MS, () => renderLeaderboard());
  }

  /* ---------- табло ---------- */

  function boardRowHtml(row: ScoreRow, idx: number, maxScore: number): string {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : String(row.rank);
    const prev = state.prevRanks.get(row.id);
    let move = '';
    if (prev !== undefined && prev > row.rank) {
      move = `<span class="nyq-board__move nyq-board__move--up" title="Поднялся на ${prev - row.rank}">▲${prev - row.rank}</span>`;
    } else if (prev !== undefined && prev < row.rank) {
      move = `<span class="nyq-board__move nyq-board__move--down" title="Опустился на ${row.rank - prev}">▼${row.rank - prev}</span>`;
    }
    const fill = maxScore > 0 ? Math.max(0.06, row.score / maxScore) : 0;
    return `<li class="nyq-board__row${idx < 3 ? ' nyq-board__row--top' : ''}" style="--i:${idx};--fill:${fill.toFixed(3)}">
      <span class="nyq-board__fill" aria-hidden="true"></span>
      <span class="nyq-board__rank">${medal}</span>
      <span class="nyq-board__avatar" aria-hidden="true">${esc(row.avatar)}</span>
      <span class="nyq-board__name"><span class="nyq-board__name-text">${esc(row.nickname)}</span>${move}</span>
      ${row.delta > 0 ? `<span class="nyq-board__delta">+${fmtScore(row.delta)}</span>` : ''}
      <span class="nyq-board__score" data-count-to="${row.score}" data-player="${esc(row.id)}">0</span>
    </li>`;
  }

  /** Очки на табло набегают от прошлого результата к новому. */
  function runCountUp(): void {
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-count-to]'));
    if (!nodes.length) return;
    const items = nodes.map((el) => ({
      el,
      to: Number(el.dataset.countTo) || 0,
      from: state.prevScores.get(el.dataset.player ?? '') ?? 0,
    }));
    const startAt = performance.now();
    const dur = 800;
    for (const it of items) it.el.textContent = fmtScore(it.from);
    const step = (now: number) => {
      const p = Math.min(1, (now - startAt) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      for (const it of items) it.el.textContent = fmtScore(Math.round(it.from + (it.to - it.from) * ease));
      if (p < 1) state.countRaf = requestAnimationFrame(step);
      else state.countRaf = 0;
    };
    state.countRaf = requestAnimationFrame(step);
  }

  function renderLeaderboard(): void {
    clearTimers();
    state.phase = 'leaderboard';
    state.seq += 1;
    state.scores = rankPlayers(roster(), state.deltas);
    const msg: LeaderboardMsg = { index: state.index, total: state.questions.length, scores: state.scores, seq: state.seq };
    send('leaderboard', msg);
    const rows = state.scores.slice(0, 10);
    const maxScore = state.scores[0]?.score ?? 0;
    const isLast = state.index >= state.questions.length - 1;
    root.innerHTML = `<section class="nyq-host nyq-host--board">
      ${topbar()}
      <div class="nyq-board">
        <header class="nyq-board__head">
          <p class="nyq-kicker">После вопроса ${state.index + 1}</p>
          <h2 class="nyq-board__title">Табло</h2>
        </header>
        ${rows.length ? `<ol class="nyq-board__list">${rows.map((r, i) => boardRowHtml(r, i, maxScore)).join('')}</ol>` : `<p class="nyq-muted">Пока никто не отвечал.</p>`}
      </div>
      <div class="nyq-board__actions">
        <div class="nyq-next">
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="next">${isLast ? 'Итоги →' : 'Дальше →'}</button>
          <p class="nyq-next__hint">${isLast ? 'Финал' : 'Следующий вопрос'} через <b data-auto-label>${Math.ceil(AUTO_BOARD_MS / 1000)}</b> с</p>
          <span class="nyq-next__track"><span class="nyq-next__fill" style="--auto-ms:${AUTO_BOARD_MS}ms"></span></span>
        </div>
      </div>
    </section>`;
    runCountUp();
    sounds.scorePop();
    scheduleAuto(AUTO_BOARD_MS, () => nextFromLeaderboard());
  }

  /* ---------- подиум ---------- */

  function podiumColHtml(row: ScoreRow | undefined, place: 1 | 2 | 3): string {
    if (!row) return '';
    return `<div class="nyq-podium__col nyq-podium__col--${place}" style="--i:${place}">
      ${place === 1 ? '<span class="nyq-podium__crown" aria-hidden="true">👑</span>' : ''}
      <span class="nyq-podium__avatar" aria-hidden="true">${esc(row.avatar)}</span>
      <span class="nyq-podium__name">${esc(row.nickname)}</span>
      <span class="nyq-podium__score">${fmtScore(row.score)}</span>
      <div class="nyq-podium__stand"><span>${place}</span></div>
    </div>`;
  }

  function finishGame(): void {
    clearTimers();
    state.phase = 'podium';
    state.seq += 1;
    state.scores = rankPlayers(roster(), state.deltas);
    const msg: PodiumMsg = { scores: state.scores, seq: state.seq };
    send('podium', msg);
    const [first, second, third] = state.scores;
    const rest = state.scores.slice(3, 12);
    root.innerHTML = `<section class="nyq-host nyq-host--podium">
      <div class="nyq-podium__beams" aria-hidden="true"><span class="nyq-podium__beam nyq-podium__beam--l"></span><span class="nyq-podium__beam nyq-podium__beam--r"></span></div>
      ${topbar()}
      <h2 class="nyq-podium__title">Победители</h2>
      <div class="nyq-podium">
        ${podiumColHtml(second, 2)}
        ${podiumColHtml(first, 1)}
        ${podiumColHtml(third, 3)}
      </div>
      ${
        rest.length
          ? `<ol class="nyq-podium__rest">${rest
              .map(
                (r, i) => `<li class="nyq-podium__rest-row" style="--i:${i}">
                  <span class="nyq-podium__rest-rank">${i + 4}</span>
                  <span aria-hidden="true">${esc(r.avatar)}</span>
                  <span class="nyq-podium__rest-name">${esc(r.nickname)}</span>
                  <span class="nyq-podium__rest-score">${fmtScore(r.score)}</span>
                </li>`,
              )
              .join('')}</ol>`
          : ''
      }
      <div class="nyq-podium__actions">
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="again">Ещё раз с этим составом</button>
        <button class="nyq-btn nyq-btn--ghost nyq-btn--xl" data-action="reset">Новая игра</button>
      </div>
    </section>`;
    sounds.fanfare();
    window.setTimeout(() => {
      if (state.phase === 'podium') sounds.playJingle(true);
    }, 1200);
    state.stopCelebrate = celebrate(8000);
    state.stopFireworks = fireworks(7000);
    sideCannons();
  }

  function startGame(): void {
    if (!state.questions.length) return;
    state.index = 0;
    for (const p of state.players.values()) p.score = 0;
    state.deltas.clear();
    state.scores = [];
    sounds.stopJingle();
    sounds.unlock();
    sounds.playJingle(false);
    startCountdown();
  }

  function nextFromLeaderboard(): void {
    if (state.index >= state.questions.length - 1) {
      finishGame();
      return;
    }
    state.index += 1;
    startCountdown();
  }

  function replaySameRoom(): void {
    clearTimers();
    stopFx();
    sounds.stopJingle();
    for (const p of state.players.values()) p.score = 0;
    state.deltas.clear();
    state.answers.clear();
    state.scores = [];
    state.index = 0;
    renderLobby();
    sendLobby();
  }

  function resetToSetup(): void {
    clearTimers();
    stopTicker();
    stopFx();
    sounds.stopJingle();
    send('closed', { reason: 'Ведущий начал новую игру' });
    state.channel?.leave();
    state.channel = null;
    state.players.clear();
    state.seenIds.clear();
    state.lobbySignature = '';
    void renderSetup();
  }

  function primaryAction(): string | null {
    switch (state.phase) {
      case 'lobby':
        return state.players.size ? 'start' : null;
      case 'reveal':
        return 'to-leaderboard';
      case 'leaderboard':
        return 'next';
      case 'setup':
        return 'create';
      default:
        return null;
    }
  }

  /* ---------- события ---------- */

  const offClicks = onClickAction(root, async (action, el) => {
    switch (action) {
      case 'create': {
        sounds.unlock();
        sounds.click();
        const shuffleBox = root.querySelector<HTMLInputElement>('#shuffle');
        if (shuffleBox) state.shuffleOptions = shuffleBox.checked;
        await createRoom();
        break;
      }
      case 'start': {
        sounds.click();
        startGame();
        break;
      }
      case 'copy-link': {
        try {
          await navigator.clipboard.writeText(joinLink(state.code));
          el.textContent = 'Ссылка скопирована ✓';
        } catch {
          el.textContent = joinLink(state.code);
        }
        break;
      }
      case 'to-leaderboard': {
        sounds.click();
        renderLeaderboard();
        break;
      }
      case 'next': {
        sounds.click();
        nextFromLeaderboard();
        break;
      }
      case 'again': {
        sounds.click();
        replaySameRoom();
        break;
      }
      case 'reset': {
        sounds.click();
        resetToSetup();
        break;
      }
      default:
        break;
    }
  });

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName)) return;
    const action = primaryAction();
    if (!action) return;
    event.preventDefault();
    root.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click();
  };
  window.addEventListener('keydown', onKeydown);

  void renderSetup();

  return () => {
    clearTimers();
    stopTicker();
    stopFx();
    sounds.stopJingle();
    state.channel?.leave();
    offClicks();
    window.removeEventListener('keydown', onKeydown);
  };
}

