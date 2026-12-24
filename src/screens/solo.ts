import { loadBank, playableQuestions } from '../core/bank';
import { burstAt } from '../core/confetti';
import { pointsFor } from '../core/scoring';
import { shuffleQuestion } from '../core/questions';
import { sounds } from '../core/sounds';
import type { Bank, Question } from '../core/types';
import { clamp, esc, fmtScore, onClickAction, plural, qs } from '../ui/dom';
import { mediaHtml } from '../ui/media';
import { shapeSvg } from '../ui/shapes';

type SoloStep = 'loading' | 'intro' | 'question' | 'reveal' | 'done' | 'error';

const RING_C = 2 * Math.PI * 42;

export function mountSolo(root: HTMLElement, params: URLSearchParams): () => void {
  const prefer = params.get('source') === 'bundled' ? 'bundled' : 'draft';
  const state = {
    step: 'loading' as SoloStep,
    bank: null as Bank | null,
    source: 'bundled' as 'draft' | 'bundled',
    questions: [] as Question[],
    index: 0,
    score: 0,
    correctCount: 0,
    answers: [] as Array<{ option: number | null; elapsed: number }>,
    endsAt: 0,
    questionStart: 0,
    startedAt: 0,
    chosen: null as number | null,
    raf: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
    tickAt: 99,
    error: '',
  };

  function clearTimers(): void {
    cancelAnimationFrame(state.raf);
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function topbar(): string {
    return `<header class="nyq-topbar">
      <a class="nyq-link" href="#/">← На главную</a>
      <span class="nyq-brand">🎄 Соло-прогон</span>
    </header>`;
  }

  function startRun(): void {
    if (!state.bank) return;
    state.questions = playableQuestions(state.bank).map((q) => shuffleQuestion(q));
    state.index = 0;
    state.score = 0;
    state.correctCount = 0;
    state.answers = [];
    if (!state.questions.length) {
      state.step = 'error';
      state.error = 'В банке нет включённых вопросов — загляните в админку.';
      render();
      return;
    }
    sounds.unlock();
    startQuestion();
  }

  function renderIntro(): void {
    clearTimers();
    state.step = 'intro';
    const bank = state.bank;
    const total = bank ? playableQuestions(bank).length : 0;
    const minutes = bank ? Math.round(playableQuestions(bank).reduce((s, q) => s + q.timeLimit, 0) / 60) : 0;
    root.innerHTML = `<section class="nyq-solo">
      ${topbar()}
      <div class="nyq-card nyq-setup">
        <p class="nyq-kicker">Проверка банка вопросов</p>
        <h1 class="nyq-setup__title">Соло-прогон</h1>
        <ul class="nyq-setup__facts">
          <li><b>${total}</b><span>${plural(total, 'вопрос', 'вопроса', 'вопросов')}</span></li>
          <li><b>≈ ${minutes} мин</b><span>на прохождение</span></li>
          <li><b>${bank ? (playableQuestions(bank).filter((q) => q.media.kind !== 'none').length) : 0}</b><span>с медиа</span></li>
        </ul>
        <p class="nyq-setup__source">Банк: ${state.source === 'draft' ? 'черновик из админки' : 'встроенный'} · ${esc(bank?.meta.title ?? '')}</p>
        <p class="nyq-setup__hint">Варианты ответов перемешиваются, очки — как в настоящей игре: 500–1000 за скорость.</p>
        <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="start">Начать прогон →</button>
      </div>
    </section>`;
  }

  function questionScreen(q: Question, mode: 'question' | 'reveal'): void {
    const options = q.options;
    const max = mode === 'reveal' ? 1 : undefined;
    root.innerHTML = `<section class="nyq-solo nyq-solo--${mode}">
      <header class="nyq-topbar">
        <a class="nyq-link" href="#/">← На главную</a>
        <span class="nyq-brand">🎄 Соло-прогон</span>
      </header>
      <header class="nyq-hud">
        <div class="nyq-hud__left">
          <span class="nyq-hud__counter">Вопрос <b>${state.index + 1}</b> из ${state.questions.length}</span>
          <span class="nyq-hud__answered">Очки: <b>${fmtScore(state.score)}</b></span>
        </div>
        <div class="nyq-timer${mode === 'reveal' ? ' nyq-timer--done' : ''}" id="solo-timer" role="timer">
          ${
            mode === 'reveal'
              ? '<span class="nyq-timer__num">✓</span>'
              : `<svg class="nyq-timer__ring" viewBox="0 0 100 100" aria-hidden="true">
                  <circle class="nyq-timer__track" cx="50" cy="50" r="42"></circle>
                  <circle class="nyq-timer__arc" cx="50" cy="50" r="42" transform="rotate(-90 50 50)"></circle>
                </svg>
                <span class="nyq-timer__num" id="solo-timer-num">${q.timeLimit}</span>`
          }
        </div>
      </header>
      <div class="nyq-stage">
        <div class="nyq-stage__prompt-wrap">
          <h2 class="nyq-stage__prompt">${esc(q.prompt)}</h2>
          ${mediaHtml(q.media, { autoplay: mode === 'question' })}
        </div>
        <div class="nyq-options nyq-options--${options.length} nyq-options--clickable">
          ${options
            .map((opt, i) => {
              const cls = ['nyq-option', `nyq-option--${i}`];
              if (mode === 'reveal') {
                cls.push(i === q.correct ? 'is-correct' : 'is-dim');
                if (state.chosen === i) cls.push('is-chosen');
              }
              return `<div class="${cls.join(' ')}" style="--i:${i}" ${mode === 'question' ? `data-action="answer" data-option="${i}" role="button" tabindex="0"` : ''}>
                <span class="nyq-option__shape">${shapeSvg(i, 'nyq-option__glyph')}</span>
                <span class="nyq-option__text">${esc(opt)}</span>
              </div>`;
            })
            .join('')}
        </div>
        ${
          mode === 'reveal'
            ? `<div class="nyq-revealbar">
                <div class="nyq-revealbar__text">
                  <p class="nyq-revealbar__answer">Верный ответ: <b>${esc(options[q.correct])}</b>${
                    state.chosen === q.correct ? ` <span class="nyq-chip nyq-chip--ok">+${fmtScore(state.answers[state.index]?.elapsed !== undefined ? pointsFor(state.answers[state.index].elapsed, q.timeLimit * 1000) : 0)}</span>` : ''
                  }</p>
                  ${q.explanation ? `<p class="nyq-revealbar__explain">${esc(q.explanation)}</p>` : ''}
                  ${q.media.credit ? `<p class="nyq-revealbar__credit">${esc(q.media.credit)}</p>` : ''}
                </div>
                <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="next">${state.index >= state.questions.length - 1 ? 'Итоги →' : 'Дальше →'}</button>
              </div>`
            : ''
        }
      </div>
    </section>`;
    void max;
  }

  function startQuestion(): void {
    clearTimers();
    const q = state.questions[state.index];
    if (!q) return;
    state.step = 'question';
    state.chosen = null;
    state.questionStart = Date.now();
    state.endsAt = state.questionStart + q.timeLimit * 1000;
    state.tickAt = q.timeLimit;
    questionScreen(q, 'question');
    startTimerLoop();
  }

  function startTimerLoop(): void {
    const q = state.questions[state.index];
    const limitMs = q.timeLimit * 1000;
    const tick = () => {
      if (state.step !== 'question') return;
      const remaining = state.endsAt - Date.now();
      const frac = clamp(remaining / limitMs, 0, 1);
      const arc = root.querySelector<SVGCircleElement>('.nyq-timer__arc');
      if (arc) {
        arc.style.strokeDasharray = String(RING_C);
        arc.style.strokeDashoffset = String(RING_C * (1 - frac));
      }
      const num = root.querySelector<HTMLElement>('#solo-timer-num');
      if (num) num.textContent = String(Math.max(0, Math.ceil(remaining / 1000)));
      const timer = root.querySelector<HTMLElement>('#solo-timer');
      if (timer) timer.classList.toggle('is-low', remaining <= 5000);
      const sec = Math.ceil(remaining / 1000);
      if (sec <= 5 && sec > 0 && sec < state.tickAt) {
        state.tickAt = sec;
        sounds.tick();
      }
      if (remaining <= 0) {
        finishQuestion(null);
        return;
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  function finishQuestion(chosen: number | null): void {
    if (state.step !== 'question') return;
    clearTimers();
    const q = state.questions[state.index];
    const elapsed = clamp(Date.now() - state.questionStart, 0, q.timeLimit * 1000);
    state.chosen = chosen;
    const isRight = chosen === q.correct;
    const pts = isRight ? pointsFor(elapsed, q.timeLimit * 1000) : 0;
    if (isRight) {
      state.score += pts;
      state.correctCount += 1;
    }
    state.answers[state.index] = { option: chosen, elapsed };
    state.step = 'reveal';
    questionScreen(q, 'reveal');
    if (isRight) {
      sounds.correct();
      burstAt(0.5, 0.4, 0.7);
    } else {
      sounds.wrong();
    }
  }

  function renderDone(): void {
    clearTimers();
    state.step = 'done';
    const total = state.questions.length;
    const pct = total ? Math.round((state.correctCount / total) * 100) : 0;
    const verdict = pct >= 85 ? 'Вы знаете о Новом годе всё!' : pct >= 60 ? 'Отличный результат!' : pct >= 35 ? 'Неплохо, но есть куда расти' : 'Самое время пересмотреть классику';
    root.innerHTML = `<section class="nyq-solo nyq-solo--done">
      ${topbar()}
      <div class="nyq-card nyq-setup nyq-solo__final">
        <p class="nyq-kicker">Прогон завершён</p>
        <h1 class="nyq-setup__title">${fmtScore(state.score)} очков</h1>
        <p class="nyq-solo__verdict">${esc(verdict)}</p>
        <ul class="nyq-setup__facts">
          <li><b>${state.correctCount} / ${total}</b><span>верных ответов</span></li>
          <li><b>${pct}%</b><span>точность</span></li>
        </ul>
        <div class="nyq-editor__actions">
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="start">Ещё раз</button>
          <a class="nyq-btn nyq-btn--ghost nyq-btn--xl" href="#/admin">В админку</a>
          <a class="nyq-btn nyq-btn--ghost nyq-btn--xl" href="#/">На главную</a>
        </div>
      </div>
    </section>`;
    if (pct >= 60) sounds.fanfare();
  }

  function render(): void {
    if (state.step === 'loading') {
      root.innerHTML = `<section class="nyq-solo">${topbar()}
        <div class="nyq-host__loading"><span class="nyq-spinner" aria-hidden="true"></span><p>Загружаем вопросы…</p></div>
      </section>`;
      return;
    }
    if (state.step === 'error') {
      root.innerHTML = `<section class="nyq-solo">${topbar()}
        <div class="nyq-card nyq-setup">
          <p class="nyq-kicker">Ой</p>
          <h1 class="nyq-setup__title">Не получилось</h1>
          <p class="nyq-note nyq-note--warn">${esc(state.error)}</p>
          <a class="nyq-btn nyq-btn--primary nyq-btn--xl" href="#/admin">Открыть админку</a>
        </div>
      </section>`;
    }
  }

  async function init(): Promise<void> {
    state.step = 'loading';
    render();
    const loaded = await loadBank(prefer);
    state.bank = loaded.bank;
    state.source = loaded.source;
    if (loaded.errors.length && !loaded.bank.questions.length) {
      state.step = 'error';
      state.error = loaded.errors[0];
      render();
      return;
    }
    renderIntro();
  }

  const offClicks = onClickAction(root, (action, el) => {
    switch (action) {
      case 'start': {
        sounds.click();
        startRun();
        break;
      }
      case 'answer': {
        if (state.step !== 'question') return;
        const option = Number(el.dataset.option);
        if (Number.isInteger(option)) finishQuestion(option);
        break;
      }
      case 'next': {
        sounds.click();
        if (state.index >= state.questions.length - 1) {
          renderDone();
        } else {
          state.index += 1;
          startQuestion();
        }
        break;
      }
      default:
        break;
    }
  });

  const onKeydown = (event: KeyboardEvent) => {
    if (state.step === 'reveal' && (event.key === 'Enter' || event.key === ' ')) {
      const target = event.target as HTMLElement | null;
      if (target && /^(BUTTON|A|INPUT|TEXTAREA)$/.test(target.tagName)) return;
      event.preventDefault();
      qs<HTMLElement>('[data-action="next"]', root)?.click();
    }
  };
  window.addEventListener('keydown', onKeydown);

  void init();

  return () => {
    clearTimers();
    offClicks();
    window.removeEventListener('keydown', onKeydown);
  };
}
