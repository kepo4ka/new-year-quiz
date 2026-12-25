import { burstAt } from '../core/confetti';
import { normalizeCode, CODE_LENGTH } from '../core/room-code';
import { sounds } from '../core/sounds';
import { KEYS, readJson, writeJson } from '../core/storage';
import type {
  ClosedMsg,
  LeaderboardMsg,
  LobbyMsg,
  PlayerInfo,
  PodiumMsg,
  RevealMsg,
  ScoreRow,
  StateMsg,
  TickMsg,
} from '../core/types';
import { createRoomChannel, isRealtimeConfigured, resetRealtimeSocket, type RoomTransport } from '../net/realtime';
import { clamp, esc, fmtScore, onClickAction, plural } from '../ui/dom';
import { shapeSvg } from '../ui/shapes';

const AVATARS = ['❄️', '🎅', '🎄', '🦌', '⛄', '🔔', '🎁', '🧝'];
const JOIN_TIMEOUT_MS = 7000;
/** Ведущий шлёт тик раз в 4 с: если он молчит дольше — спрашиваем состояние, потом переподключаемся. */
const HOST_SILENCE_MS = 6500;
/** Сколько ждём ответ ведущего на sync, прежде чем признать канал мёртвым. */
const SYNC_ACK_MS = 2000;
/** Сколько ждём подтверждения сервера на отправленный ответ. */
const ANSWER_ACK_MS = 2500;

interface SavedPlayer {
  id: string;
  nickname: string;
  avatar: string;
}

type Step = 'form' | 'connecting' | 'lobby' | 'countdown' | 'question' | 'answered' | 'timeup' | 'reveal' | 'leaderboard' | 'podium' | 'closed';

function makePlayerId(): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `p_${rnd}`;
}

const SESSION_ID_KEY = 'nyq.player.id';

/** id живёт в sessionStorage: своя вкладка — свой игрок (удобно для репетиции в двух вкладках). */
function loadPlayerId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const fresh = makePlayerId();
    sessionStorage.setItem(SESSION_ID_KEY, fresh);
    return fresh;
  } catch {
    return makePlayerId();
  }
}

export function mountPlayer(root: HTMLElement, params: URLSearchParams): () => void {
  const saved = readJson<Partial<SavedPlayer>>(KEYS.player, {});
  const me: Required<SavedPlayer> = {
    id: loadPlayerId(),
    nickname: saved.nickname || '',
    avatar: AVATARS.includes(saved.avatar || '') ? (saved.avatar as string) : AVATARS[0],
  };

  const state = {
    step: 'form' as Step,
    code: normalizeCode(params.get('code') ?? ''),
    channel: null as RoomTransport | null,
    index: -1,
    question: null as Extract<StateMsg, { phase: 'question' }> | null,
    myAnswer: null as { index: number; option: number; elapsed: number } | null,
    questionStartLocal: 0,
    raf: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
    joinAttempts: 0,
    players: [] as PlayerInfo[],
    total: 0,
    myScore: 0,
    tickAt: 99,
    title: 'Новогодний квиз',
    lastSeq: 0,
    deadline: 0,
    lastSyncAt: 0,
    lastHostMsgAt: 0,
    syncAt: 0,
    syncDeadline: 0,
    reconnecting: false,
    watchTimer: null as number | null,
  };

  /* ---------- утилиты ---------- */

  function clearTimers(): void {
    cancelAnimationFrame(state.raf);
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function send(event: string, payload: object): void {
    state.channel?.send(event, payload);
  }

  function announce(): void {
    send('join', { id: me.id, nickname: me.nickname, avatar: me.avatar });
  }

  /** Сообщения ведущего пронумерованы (seq): устаревшие адресные ответы не откатывают экран назад. */
  function acceptSeq(seq?: number): boolean {
    if (typeof seq !== 'number' || !Number.isFinite(seq)) return true;
    if (seq < state.lastSeq) return false;
    state.lastSeq = seq;
    return true;
  }

  /** Любое сообщение ведущего (включая тик) — доказательство, что связь жива. */
  function markHostMsg(): void {
    state.lastHostMsgAt = Date.now();
    state.syncAt = 0;
    state.syncDeadline = 0;
  }

  function requestSync(): void {
    if (!state.channel) return;
    const now = Date.now();
    state.lastSyncAt = now;
    state.syncAt = now;
    state.syncDeadline = now + SYNC_ACK_MS;
    send('sync', { id: me.id, nickname: me.nickname, avatar: me.avatar });
  }

  function stopWatch(): void {
    if (state.watchTimer !== null) {
      window.clearInterval(state.watchTimer);
      state.watchTimer = null;
    }
  }

  /**
   * Сторож связи. Канал Supabase может «залипнуть»: статус joined, а сообщения не ходят.
   * Тогда: ведущий молчит дольше обычного -> просим состояние (sync); на sync не ответили ->
   * пересоздаём канал с нуля. Плюс страховка по дедлайну фазы.
   */
  function startWatch(): void {
    stopWatch();
    state.watchTimer = window.setInterval(() => {
      if (state.reconnecting) return;
      if (state.step === 'form' || state.step === 'connecting' || state.step === 'podium' || state.step === 'closed') return;
      if (!state.channel) {
        void hardReconnect();
        return;
      }
      const now = Date.now();
      if (state.syncAt && now > state.syncDeadline && state.lastHostMsgAt < state.syncAt) {
        void hardReconnect();
        return;
      }
      if (state.lastHostMsgAt && now - state.lastHostMsgAt > HOST_SILENCE_MS && now - state.lastSyncAt > 1500) {
        requestSync();
        return;
      }
      if (state.deadline && now > state.deadline && now - state.lastSyncAt > 2000) requestSync();
    }, 1000);
  }

  const onWake = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (!state.channel || state.reconnecting) return;
    if (state.step === 'form' || state.step === 'connecting' || state.step === 'podium' || state.step === 'closed') return;
    requestSync();
  };

  /** Подписка на сообщения ведущего для конкретного канала. */
  function bindChannel(channel: RoomTransport): void {
    channel.on<LobbyMsg>('lobby', onLobby);
    channel.on<StateMsg>('state', onState);
    channel.on<RevealMsg>('reveal', onReveal);
    channel.on<LeaderboardMsg>('leaderboard', onLeaderboard);
    channel.on<PodiumMsg>('podium', onPodium);
    channel.on<ClosedMsg>('closed', onClosed);
    channel.on<TickMsg>('tick', onTick);
    let wasJoined = false;
    channel.onStatus((status) => {
      if (status === 'joined') {
        if (wasJoined) announce();
        wasJoined = true;
      }
    });
  }

  /** Пересоздать канал с нуля: старый мог «залипнуть» в joined, не получая и не отправляя сообщения. */
  async function hardReconnect(): Promise<void> {
    if (state.reconnecting || !state.code) return;
    if (state.step === 'form' || state.step === 'connecting' || state.step === 'closed') return;
    state.reconnecting = true;
    try {
      state.channel?.leave();
      state.channel = null;
      await resetRealtimeSocket();
      const channel = createRoomChannel(state.code, { role: 'player', id: me.id, nickname: me.nickname, avatar: me.avatar });
      state.channel = channel;
      bindChannel(channel);
      await channel.connect();
      announce();
      requestSync();
    } catch {
      /* не вышло — сторож попробует ещё раз */
    } finally {
      state.reconnecting = false;
    }
  }

  function phud(): string {
    return `<header class="nyq-phud">
      <span class="nyq-phud__me"><span class="nyq-phud__avatar" aria-hidden="true">${esc(me.avatar)}</span><span class="nyq-phud__name">${esc(me.nickname)}</span></span>
      <span class="nyq-phud__score">${fmtScore(state.myScore)}</span>
    </header>`;
  }

  /* ---------- форма входа ---------- */

  function renderForm(error = ''): void {
    clearTimers();
    stopWatch();
    state.deadline = 0;
    state.syncAt = 0;
    state.syncDeadline = 0;
    state.reconnecting = false;
    state.step = 'form';
    const configured = isRealtimeConfigured();
    const codeValue = state.code;
    const digits = Array.from({ length: CODE_LENGTH }, (_, i) => codeValue[i] ?? '');
    root.innerHTML = `<section class="nyq-player nyq-player--form">
      <div class="nyq-card nyq-join">
        <a class="nyq-link" href="#/">← На главную</a>
        <p class="nyq-kicker">Вход в игру</p>
        <h1 class="nyq-join__title">Новогодний квиз</h1>
        ${
          configured
            ? ''
            : `<p class="nyq-note nyq-note--warn"><b>Локальный режим:</b> ключи Supabase не вписаны, поэтому вход работает только между вкладками этого браузера.</p>`
        }
        <form class="nyq-join__form" id="join-form" novalidate>
          <label class="nyq-field">
            <span class="nyq-field__label">Код комнаты</span>
            <span class="nyq-code-input" id="code-input">
              ${digits
                .map(
                  (d, i) =>
                    `<input class="nyq-code-input__cell" type="text" inputmode="numeric" autocomplete="off" maxlength="1" data-cell="${i}" value="${esc(d)}" aria-label="Цифра ${i + 1}">`,
                )
                .join('')}
            </span>
          </label>
          <label class="nyq-field">
            <span class="nyq-field__label">Как тебя зовут?</span>
            <input class="nyq-input" id="nick-input" type="text" maxlength="16" autocomplete="nickname" placeholder="Имя для табло" value="${esc(me.nickname)}">
          </label>
          <fieldset class="nyq-field nyq-field--avatars">
            <legend class="nyq-field__label">Твой аватар</legend>
            <div class="nyq-avatars" id="avatars">
              ${AVATARS.map(
                (a) =>
                  `<button type="button" class="nyq-avatar${a === me.avatar ? ' is-active' : ''}" data-action="avatar" data-avatar="${a}" aria-pressed="${a === me.avatar}">${a}</button>`,
              ).join('')}
            </div>
          </fieldset>
          <p class="nyq-error" id="join-error" role="alert" ${error ? '' : 'hidden'}>${esc(error)}</p>
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl" type="submit" id="join-btn">В игру →</button>
        </form>
        <p class="nyq-join__hint">Код и QR показывает ведущий на большом экране</p>
      </div>
    </section>`;

    bindCodeInput();
  }

  function bindCodeInput(): void {
    const wrap = root.querySelector<HTMLElement>('#code-input');
    if (!wrap) return;
    const cells = Array.from(wrap.querySelectorAll<HTMLInputElement>('.nyq-code-input__cell'));
    cells.forEach((cell, idx) => {
      cell.addEventListener('input', () => {
        const v = cell.value.replace(/\D+/g, '');
        if (v.length > 1) {
          // вставка кода целиком
          const all = (cells.map((c) => c.value).join('') + v).replace(/\D+/g, '').slice(0, CODE_LENGTH);
          state.code = all;
          cells.forEach((c, i) => (c.value = all[i] ?? ''));
          const next = cells[Math.min(all.length, CODE_LENGTH - 1)];
          next?.focus();
          return;
        }
        cell.value = v;
        state.code = cells.map((c) => c.value).join('');
        if (v && idx < cells.length - 1) cells[idx + 1].focus();
      });
      cell.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !cell.value && idx > 0) {
          cells[idx - 1].focus();
          cells[idx - 1].value = '';
          state.code = cells.map((c) => c.value).join('');
        }
      });
      cell.addEventListener('paste', (event) => {
        event.preventDefault();
        const text = normalizeCode(event.clipboardData?.getData('text') ?? '');
        state.code = text;
        cells.forEach((c, i) => (c.value = text[i] ?? ''));
        cells[Math.min(text.length, CODE_LENGTH - 1)]?.focus();
      });
    });
  }

  function submitJoin(): void {
    const nickInput = root.querySelector<HTMLInputElement>('#nick-input');
    const errorEl = root.querySelector<HTMLElement>('#join-error');
    const nickname = (nickInput?.value ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
    const showError = (message: string) => {
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
    };
    if (state.code.length !== CODE_LENGTH) {
      showError('Нужны все 6 цифр кода комнаты');
      return;
    }
    if (nickname.length < 2) {
      showError('Ник — хотя бы 2 символа');
      return;
    }
    me.nickname = nickname;
    writeJson(KEYS.player, me);
    sounds.unlock();
    sounds.click();
    void connect();
  }

  /* ---------- подключение ---------- */

  function renderConnecting(): void {
    state.step = 'connecting';
    root.innerHTML = `<section class="nyq-player nyq-player--connecting">
      <div class="nyq-card nyq-player__card">
        <span class="nyq-spinner nyq-spinner--big" aria-hidden="true"></span>
        <h1 class="nyq-player__hello">Стучимся в комнату ${esc(state.code)}…</h1>
        <p class="nyq-player__wait">Секунда-другая — и мы внутри</p>
        <button class="nyq-btn nyq-btn--ghost" data-action="back">← Другой код</button>
      </div>
    </section>`;
  }

  function fail(message: string): void {
    clearTimers();
    stopWatch();
    state.channel?.leave();
    state.channel = null;
    renderForm(message);
  }

  async function connect(): Promise<void> {
    clearTimers();
    stopWatch();
    state.channel?.leave();
    state.joinAttempts = 0;
    state.myScore = 0;
    state.index = -1;
    state.question = null;
    state.myAnswer = null;
    state.lastSeq = 0;
    state.deadline = 0;
    state.lastSyncAt = 0;
    state.lastHostMsgAt = 0;
    state.syncAt = 0;
    state.syncDeadline = 0;
    state.reconnecting = false;
    state.step = 'connecting';
    renderConnecting();

    const channel = createRoomChannel(state.code, { role: 'player', id: me.id, nickname: me.nickname, avatar: me.avatar });
    state.channel = channel;
    bindChannel(channel);

    try {
      await channel.connect();
    } catch {
      fail('Сервер комнат не отвечает. Проверьте интернет и попробуйте снова.');
      return;
    }
    announce();
    startWatch();
    state.timer = setTimeout(() => {
      if (state.step === 'connecting') fail('Комната не ответила. Проверьте код — его показывает ведущий.');
    }, JOIN_TIMEOUT_MS);
  }

  /* ---------- сообщения ведущего ---------- */

  function onLobby(msg: LobbyMsg): void {
    if (msg.to && msg.to !== me.id) return;
    markHostMsg();
    state.players = msg.players ?? [];
    state.total = msg.total ?? 0;
    state.title = msg.title ?? state.title;
    const mine = state.players.find((p) => p.id === me.id);
    // ведущий — источник правды по очкам: так они и возвращаются после перезахода, и сбрасываются при «Ещё раз»
    if (mine && typeof mine.score === 'number') state.myScore = mine.score;

    if (!mine && state.joinAttempts < 6) {
      state.joinAttempts += 1;
      window.setTimeout(() => {
        if (state.channel) announce();
      }, 500 * state.joinAttempts);
    }

    const awaitingStart = state.step === 'connecting' || state.step === 'lobby';
    const restarted = state.step === 'podium' || state.step === 'closed';
    if (mine && (awaitingStart || (restarted && msg.phase === 'lobby'))) {
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
      }
      if (restarted) {
        state.index = -1;
        state.question = null;
        state.myAnswer = null;
      }
      renderLobby();
    }
  }

  function renderLobby(): void {
    clearTimers();
    state.step = 'lobby';
    // старт игры ловим по тикам ведущего (seq впереди) и по сторожу связи
    state.deadline = 0;
    const count = state.players.length;
    root.innerHTML = `<section class="nyq-player nyq-player--lobby">
      <div class="nyq-card nyq-player__card">
        <span class="nyq-player__avatar-big" aria-hidden="true">${esc(me.avatar)}</span>
        <p class="nyq-kicker">Комната ${esc(state.code)}</p>
        <h1 class="nyq-player__hello">Ты в игре, ${esc(me.nickname)}!</h1>
        <p class="nyq-player__wait">Сейчас в комнате: <b>${count}</b> ${plural(count, 'игрок', 'игрока', 'игроков')}</p>
        <div class="nyq-player__loader" aria-hidden="true"><span class="nyq-spinner"></span></div>
        <p class="nyq-player__tip">Отвечай быстрее — больше очков. Вопросы на большом экране, кнопки — у тебя в руках.</p>
      </div>
    </section>`;
  }

  function onState(msg: StateMsg): void {
    if (msg.to && msg.to !== me.id) return;
    markHostMsg();
    if (!acceptSeq(msg.seq)) return;
    if (!Number.isInteger(msg.index)) return;

    if (msg.phase === 'countdown') {
      state.index = msg.index;
      state.myAnswer = null;
      state.question = null;
      renderCountdown(msg.endsAt);
      return;
    }

    if (msg.phase === 'question') {
      state.question = msg;
      state.index = msg.index;
      if (state.myAnswer && state.myAnswer.index !== msg.index) state.myAnswer = null;
      const limitMs = msg.question.timeLimit * 1000;
      const remaining = clamp(msg.endsAt - Date.now(), 0, limitMs);
      state.questionStartLocal = Date.now() - (limitMs - remaining);
      if (state.myAnswer && state.myAnswer.index === msg.index) {
        // повтор после переподключения ведущего: если он не получил ответ — досылаем (дубль он игнорирует)
        void sendAnswer(state.myAnswer);
        renderAnswered(remaining, msg.question.timeLimit);
      } else {
        renderQuestion(remaining);
      }
    }
  }

  function renderCountdown(endsAt: number): void {
    clearTimers();
    state.step = 'countdown';
    state.deadline = endsAt + 2600;
    root.innerHTML = `<section class="nyq-player nyq-player--countdown">
      ${phud()}
      <div class="nyq-countdown nyq-countdown--player">
        <p class="nyq-countdown__label">Вопрос ${state.index + 1}</p>
        <span class="nyq-countdown__num" id="p-countdown-num">3</span>
        <p class="nyq-countdown__hint">Приготовь палец</p>
      </div>
    </section>`;
    let last = -1;
    const tick = () => {
      if (state.step !== 'countdown') return;
      const left = endsAt - Date.now();
      const num = clamp(Math.ceil(left / 800), 1, 3);
      const el = root.querySelector<HTMLElement>('#p-countdown-num');
      if (el && num !== last) {
        last = num;
        el.textContent = String(num);
        el.classList.remove('nyq-countdown__num--tick');
        void el.offsetWidth;
        el.classList.add('nyq-countdown__num--tick');
      }
      if (left <= 0) return;
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  function renderQuestion(remainingMs: number): void {
    clearTimers();
    const msg = state.question;
    if (!msg) return;
    state.step = 'question';
    const q = msg.question;
    const limitMs = q.timeLimit * 1000;
    const timeLeft = clamp(remainingMs, 0, limitMs);
    state.deadline = msg.endsAt + 2600;

    root.innerHTML = `<section class="nyq-player nyq-player--question">
      ${phud()}
      <p class="nyq-prompt">${esc(q.prompt)}</p>
      <div class="nyq-ptimer" aria-hidden="true"><span class="nyq-ptimer__fill" id="p-timer-fill"></span></div>
      <div class="nyq-poptions nyq-poptions--${q.options.length}" id="poptions">
        ${q.options
          .map(
            (opt, i) => `<button type="button" class="nyq-poption nyq-poption--${i}" data-action="answer" data-option="${i}" style="--i:${i}">
              <span class="nyq-poption__shape">${shapeSvg(i, 'nyq-poption__glyph')}</span>
              <span class="nyq-poption__text">${esc(opt)}</span>
            </button>`,
          )
          .join('')}
      </div>
    </section>`;

    state.tickAt = Math.ceil(timeLeft / 1000);
    const tick = () => {
      if (state.step !== 'question') return;
      const left = state.question ? clamp(state.question.endsAt - Date.now(), 0, limitMs) : 0;
      const fill = root.querySelector<HTMLElement>('#p-timer-fill');
      if (fill) fill.style.transform = `scaleX(${(left / limitMs).toFixed(4)})`;
      const timer = root.querySelector<HTMLElement>('.nyq-ptimer');
      if (timer) timer.classList.toggle('is-low', left <= 5000);
      const sec = Math.ceil(left / 1000);
      if (sec <= 5 && sec > 0 && sec < state.tickAt) {
        state.tickAt = sec;
        sounds.tick();
        void navigator.vibrate?.(12);
      }
      if (left <= 0) {
        if (state.step === 'question') renderTimeUp();
        return;
      }
      state.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  function renderAnswered(remainingMs: number | null, timeLimit: number): void {
    clearTimers();
    const answer = state.myAnswer;
    if (!answer) return;
    state.step = 'answered';
    state.deadline = (state.question?.endsAt ?? Date.now()) + 2600;
    const q = state.question?.question;
    root.innerHTML = `<section class="nyq-player nyq-player--answered">
      ${phud()}
      <div class="nyq-panswered nyq-panswered--${answer.option}">
        <span class="nyq-panswered__shape">${shapeSvg(answer.option, 'nyq-poption__glyph')}</span>
        <h1 class="nyq-panswered__title">Ответ принят</h1>
        <p class="nyq-panswered__text">Ждём остальных…</p>
        ${q ? `<p class="nyq-panswered__hint">${esc(q.prompt)}</p>` : ''}
        <div class="nyq-player__loader" aria-hidden="true"><span class="nyq-spinner"></span></div>
      </div>
    </section>`;
    void remainingMs;
    void timeLimit;
    void navigator.vibrate?.(18);
  }

  function renderTimeUp(): void {
    clearTimers();
    state.step = 'timeup';
    state.deadline = (state.question?.endsAt ?? Date.now()) + 2600;
    root.innerHTML = `<section class="nyq-player nyq-player--timeup">
      ${phud()}
      <div class="nyq-panswered nyq-panswered--timeup">
        <span class="nyq-panswered__shape" aria-hidden="true">⌛</span>
        <h1 class="nyq-panswered__title">Время вышло</h1>
        <p class="nyq-panswered__text">Смотри на экран — сейчас покажем верный ответ</p>
      </div>
    </section>`;
  }

  function onReveal(msg: RevealMsg): void {
    if (msg.to && msg.to !== me.id) return;
    markHostMsg();
    if (!acceptSeq(msg.seq)) return;
    clearTimers();
    state.step = 'reveal';
    state.deadline = Date.now() + 11500;
    const mine = msg.scores.find((s) => s.id === me.id);
    const rows: ScoreRow[] = msg.scores ?? [];
    const myPlace = mine?.rank ?? rows.find((r) => r.id === me.id)?.rank ?? 0;
    if (mine) state.myScore = mine.score;
    const myAnswer = state.myAnswer && state.myAnswer.index === msg.index ? state.myAnswer : null;
    const isRight = myAnswer ? myAnswer.option === msg.correct : null;
    const variant = isRight === true ? 'is-correct' : isRight === false ? 'is-wrong' : 'is-missed';
    const badge = isRight === true ? '✓' : isRight === false ? '✗' : '⌛';
    const title = isRight === true ? 'Верно!' : isRight === false ? 'Мимо' : 'Не успел';
    const delta = mine?.delta ?? 0;

    root.innerHTML = `<section class="nyq-player nyq-player--result ${variant}">
      <div class="nyq-result">
        <div class="nyq-result__badge" aria-hidden="true">${badge}</div>
        <h1 class="nyq-result__title">${title}</h1>
        ${isRight === true ? `<p class="nyq-result__delta">+${fmtScore(delta)}</p>` : ''}
        <p class="nyq-result__answer">Верный ответ: <b>${esc(msg.correctText)}</b></p>
        ${msg.explanation ? `<p class="nyq-result__explain">${esc(msg.explanation)}</p>` : ''}
        ${myPlace ? `<p class="nyq-result__rank">${myPlace}-е место · ${fmtScore(state.myScore)} очков</p>` : ''}
      </div>
    </section>`;

    if (isRight === true) {
      sounds.correct();
      burstAt(0.5, 0.35, 0.8);
      void navigator.vibrate?.([18, 40, 24]);
    } else if (isRight === false) {
      sounds.wrong();
      void navigator.vibrate?.(120);
    }
  }

  function onLeaderboard(msg: LeaderboardMsg): void {
    if (msg.to && msg.to !== me.id) return;
    markHostMsg();
    if (!acceptSeq(msg.seq)) return;
    clearTimers();
    state.step = 'leaderboard';
    state.deadline = Date.now() + 10500;
    const mine = msg.scores.find((s) => s.id === me.id);
    if (mine) state.myScore = mine.score;
    const place = mine?.rank ?? 0;
    const totalPlayers = msg.scores.length;
    const placeLabel = place === 1 ? '🥇' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🎿';
    root.innerHTML = `<section class="nyq-player nyq-player--waiting">
      ${phud()}
      <div class="nyq-card nyq-player__card">
        <p class="nyq-kicker">После вопроса ${msg.index + 1} из ${msg.total}</p>
        <span class="nyq-player__avatar-big" aria-hidden="true">${placeLabel}</span>
        <h1 class="nyq-player__hello">${place ? `${place}-е место` : 'Считаем очки'}</h1>
        <p class="nyq-player__wait"><b>${fmtScore(state.myScore)}</b> очков${totalPlayers ? ` · из ${totalPlayers} ${plural(totalPlayers, 'игрока', 'игроков', 'игроков')}` : ''}</p>
        <div class="nyq-player__loader" aria-hidden="true"><span class="nyq-spinner"></span></div>
        <p class="nyq-player__tip">Смотри на экран — скоро следующий вопрос</p>
      </div>
    </section>`;
  }

  function onPodium(msg: PodiumMsg): void {
    if (msg.to && msg.to !== me.id) return;
    markHostMsg();
    if (!acceptSeq(msg.seq)) return;
    clearTimers();
    state.step = 'podium';
    state.deadline = 0;
    const mine = msg.scores.find((s) => s.id === me.id);
    const place = mine?.rank ?? 0;
    if (mine) state.myScore = mine.score;
    const medal = place === 1 ? '🏆' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🎄';
    const headline = place === 1 ? 'Победа!' : place ? `${place}-е место` : 'Игра окончена';
    root.innerHTML = `<section class="nyq-player nyq-player--final">
      <div class="nyq-card nyq-player__card">
        <span class="nyq-player__avatar-big" aria-hidden="true">${medal}</span>
        <p class="nyq-kicker">Финал</p>
        <h1 class="nyq-player__hello">${headline}</h1>
        <p class="nyq-player__wait">${fmtScore(state.myScore)} очков · ${esc(me.nickname)}</p>
        <p class="nyq-player__tip">Спасибо за игру! Можно закрыть вкладку или сыграть ещё раз с нового кода.</p>
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="restart">В другую комнату</button>
      </div>
    </section>`;
    if (place === 1) {
      sounds.fanfare();
      burstAt(0.5, 0.3, 1.2);
    }
  }

  function onClosed(msg: ClosedMsg): void {
    if ((msg as { to?: string }).to && (msg as { to?: string }).to !== me.id) return;
    markHostMsg();
    clearTimers();
    state.step = 'closed';
    state.deadline = 0;
    stopWatch();
    state.channel?.leave();
    state.channel = null;
    root.innerHTML = `<section class="nyq-player nyq-player--closed">
      <div class="nyq-card nyq-player__card">
        <span class="nyq-player__avatar-big" aria-hidden="true">🎄</span>
        <h1 class="nyq-player__hello">Комната закрыта</h1>
        <p class="nyq-player__wait">${esc(msg.reason || 'Ведущий завершил игру')}</p>
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="restart">Войти в другую комнату</button>
      </div>
    </section>`;
  }

  /** Тик ведущего: связь жива; если его seq впереди нашего — мы пропустили фазу, просим состояние. */
  function onTick(msg: TickMsg): void {
    markHostMsg();
    if (typeof msg.seq === 'number' && msg.seq > state.lastSeq && Date.now() - state.lastSyncAt > 1500) {
      requestSync();
    }
  }

  /** Отправить ответ ведущему; повторный ответ с тем же index ведущий игнорирует. */
  function sendAnswer(answer: { index: number; option: number; elapsed: number }): Promise<boolean> {
    const channel = state.channel;
    if (!channel) return Promise.resolve(false);
    return channel.sendAck(
      'answer',
      { id: me.id, index: answer.index, option: answer.option, elapsed: Math.round(answer.elapsed) },
      ANSWER_ACK_MS,
    );
  }

  function submitAnswer(option: number): void {
    if (state.step !== 'question' || !state.question) return;
    if (state.myAnswer && state.myAnswer.index === state.index) return;
    const q = state.question;
    const limitMs = q.question.timeLimit * 1000;
    const elapsed = clamp(Date.now() - state.questionStartLocal, 0, limitMs);
    const remaining = clamp(q.endsAt - Date.now(), 0, limitMs);
    const answer = { index: state.index, option, elapsed };
    state.myAnswer = answer;
    sounds.click();
    renderAnswered(remaining, q.question.timeLimit);
    // Ответ важнее всего: если сервер не подтвердил отправку, связь мертва — переподключаемся
    // и даём ответить заново (ведущий игнорирует повтор, если первый ответ всё же дошёл).
    void sendAnswer(answer).then((ok) => {
      if (ok) return;
      if (state.myAnswer === answer) state.myAnswer = null;
      void hardReconnect();
    });
  }

  function backToForm(): void {
    clearTimers();
    state.channel?.leave();
    state.channel = null;
    renderForm();
  }

  /* ---------- события ---------- */

  const offClicks = onClickAction(root, (action, el) => {
    switch (action) {
      case 'avatar': {
        const avatar = el.dataset.avatar ?? AVATARS[0];
        me.avatar = AVATARS.includes(avatar) ? avatar : AVATARS[0];
        root.querySelectorAll<HTMLElement>('.nyq-avatar').forEach((btn) => {
          const active = btn.dataset.avatar === me.avatar;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        });
        sounds.unlock();
        sounds.click();
        writeJson(KEYS.player, me);
        break;
      }
      case 'answer': {
        const option = Number(el.dataset.option);
        if (Number.isInteger(option)) submitAnswer(option);
        break;
      }
      case 'back': {
        backToForm();
        break;
      }
      case 'restart': {
        state.code = '';
        backToForm();
        break;
      }
      default:
        break;
    }
  });

  const onSubmit = (event: SubmitEvent) => {
    if ((event.target as HTMLElement | null)?.id === 'join-form') {
      event.preventDefault();
      submitJoin();
    }
  };
  root.addEventListener('submit', onSubmit as EventListener);
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', onWake);

  renderForm();

  return () => {
    clearTimers();
    stopWatch();
    document.removeEventListener('visibilitychange', onWake);
    window.removeEventListener('online', onWake);
    state.channel?.leave();
    offClicks();
    root.removeEventListener('submit', onSubmit as EventListener);
  };
}


