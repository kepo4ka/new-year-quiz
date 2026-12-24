import type { Bank, Media, MediaKind, PublicQuestion, Question } from './types';

const KINDS: MediaKind[] = ['none', 'image', 'youtube', 'audio'];
export const DEFAULT_TIME = 20;
export const MIN_TIME = 10;
export const MAX_TIME = 90;

const BASE = (import.meta.env?.BASE_URL as string | undefined) ?? '/';

/** Путь к ассету из public/ с учётом base GitHub Pages. Абсолютные URL не трогаем. */
export function assetUrl(src: string, base: string = BASE): string {
  if (!src) return '';
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const clean = src.startsWith('/') ? src.slice(1) : src;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${clean}`;
}

export function normalizeMedia(raw: unknown): Media {
  const m = (raw ?? {}) as Record<string, unknown>;
  const kind = KINDS.includes(m.kind as MediaKind) ? (m.kind as MediaKind) : 'none';
  const media: Media = { kind };
  if (typeof m.src === 'string' && m.src.trim()) media.src = m.src.trim();
  if (typeof m.youtubeId === 'string' && m.youtubeId.trim()) media.youtubeId = m.youtubeId.trim();
  if (typeof m.start === 'number' && Number.isFinite(m.start)) media.start = Math.max(0, Math.floor(m.start));
  if (typeof m.end === 'number' && Number.isFinite(m.end)) media.end = Math.max(0, Math.floor(m.end));
  if (typeof m.credit === 'string' && m.credit.trim()) media.credit = m.credit.trim();
  return media;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateQuestion(raw: unknown): ValidationResult {
  const errors: string[] = [];
  const q = (raw ?? {}) as Record<string, unknown>;
  if (typeof q.id !== 'string' || !q.id.trim()) errors.push('Нет id вопроса');
  if (typeof q.prompt !== 'string' || !q.prompt.trim()) errors.push('Пустой текст вопроса');
  if (!Array.isArray(q.options)) {
    errors.push('Нет вариантов ответа');
  } else {
    const options = q.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0);
    if (options.length < 2) errors.push('Нужно минимум 2 варианта');
    if (q.options.length > 4) errors.push('Вариантов не больше 4');
    if (typeof q.correct !== 'number' || !Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) {
      errors.push('Не выбран правильный вариант');
    }
  }
  if (typeof q.timeLimit !== 'number' || q.timeLimit < MIN_TIME || q.timeLimit > MAX_TIME) {
    errors.push(`Лимит времени от ${MIN_TIME} до ${MAX_TIME} секунд`);
  }
  const media = normalizeMedia(q.media);
  if (media.kind === 'youtube' && !media.youtubeId) errors.push('У видео нет id ролика');
  if ((media.kind === 'image' || media.kind === 'audio') && !media.src) errors.push('Не указан файл медиа');
  if (media.kind === 'youtube' && media.start !== undefined && media.end !== undefined && media.end <= media.start) {
    errors.push('Конец видео-отрезка должен быть позже начала');
  }
  return { ok: errors.length === 0, errors };
}

export function validateBank(raw: unknown): ValidationResult & { bank?: Bank } {
  const errors: string[] = [];
  const data = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    return { ok: false, errors: ['В банке нет вопросов'] };
  }
  const seen = new Set<string>();
  const questions = data.questions as Record<string, unknown>[];
  questions.forEach((q, i) => {
    const res = validateQuestion(q);
    const label = typeof q?.prompt === 'string' && q.prompt.trim() ? `«${String(q.prompt).slice(0, 32)}…»` : `#${i + 1}`;
    res.errors.forEach((e) => errors.push(`Вопрос ${i + 1} ${label}: ${e}`));
    const id = String(q?.id ?? '');
    if (id) {
      if (seen.has(id)) errors.push(`Вопрос ${i + 1}: id «${id}» повторяется`);
      seen.add(id);
    }
  });
  if (errors.length) return { ok: false, errors };
  const metaRaw = (data.meta ?? {}) as Record<string, unknown>;
  const bank: Bank = {
    meta: {
      title: typeof metaRaw.title === 'string' && metaRaw.title.trim() ? metaRaw.title : 'Новогодний квиз',
      version: typeof metaRaw.version === 'number' ? metaRaw.version : 1,
    },
    questions: questions.map((q) => ({
      id: String(q.id),
      prompt: String(q.prompt),
      media: normalizeMedia(q.media),
      options: (q.options as unknown[]).map((o) => String(o)),
      correct: Number(q.correct),
      timeLimit: Number(q.timeLimit),
      explanation: typeof q.explanation === 'string' ? q.explanation : '',
      enabled: q.enabled !== false,
    })),
  };
  return { ok: true, errors: [], bank };
}

/** Перемешивает варианты ответа, чтобы правильный не стоял всегда на одном месте. */
export function shuffleQuestion(q: Question, rng: () => number = Math.random): Question {
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...q,
    options: order.map((i) => q.options[i]),
    correct: order.indexOf(q.correct),
  };
}

export function toPublicQuestion(q: Question): PublicQuestion {
  return { id: q.id, prompt: q.prompt, media: q.media, options: q.options, timeLimit: q.timeLimit };
}

export function questionTypeLabel(q: Question): string {
  switch (q.media.kind) {
    case 'image':
      return 'Фото';
    case 'youtube':
      return 'Видео';
    case 'audio':
      return 'Аудио';
    default:
      return 'Текст';
  }
}

export function nextQuestionId(questions: Question[]): string {
  const nums = questions
    .map((q) => /^q(\d+)$/.exec(q.id)?.[1])
    .filter((n): n is string => Boolean(n))
    .map(Number);
  const max = nums.length ? Math.max(...nums) : 0;
  return `q${String(max + 1).padStart(2, '0')}`;
}

export function emptyQuestion(id: string): Question {
  return {
    id,
    prompt: '',
    media: { kind: 'none' },
    options: ['', '', '', ''],
    correct: 0,
    timeLimit: DEFAULT_TIME,
    explanation: '',
    enabled: true,
  };
}
