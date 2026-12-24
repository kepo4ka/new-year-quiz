import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assetUrl, nextQuestionId, questionTypeLabel, shuffleQuestion, validateBank, validateQuestion } from '../src/core/questions';
import { CODE_LENGTH, isCompleteCode, makeRoomCode, normalizeCode } from '../src/core/room-code';
import type { Bank, Question } from '../src/core/types';

const makeQ = (patch: Partial<Question> = {}): Question => ({
  id: 'q01',
  prompt: 'Вопрос?',
  media: { kind: 'none' },
  options: ['A', 'B', 'C', 'D'],
  correct: 0,
  timeLimit: 20,
  ...patch,
});

describe('validateQuestion', () => {
  it('принимает корректный вопрос', () => {
    expect(validateQuestion(makeQ()).ok).toBe(true);
  });

  it('ловит пустой текст, короткие варианты и кривой correct', () => {
    expect(validateQuestion(makeQ({ prompt: '  ' })).ok).toBe(false);
    expect(validateQuestion(makeQ({ options: ['', ' '] })).ok).toBe(false);
    expect(validateQuestion(makeQ({ correct: 9 })).ok).toBe(false);
    expect(validateQuestion(makeQ({ timeLimit: 5 })).ok).toBe(false);
    expect(validateQuestion(makeQ()).errors.length).toBe(0);
  });

  it('требует медиа для медиа-вопросов', () => {
    expect(validateQuestion(makeQ({ media: { kind: 'image' } })).ok).toBe(false);
    expect(validateQuestion(makeQ({ media: { kind: 'image', src: 'media/x.jpg' } })).ok).toBe(true);
    expect(validateQuestion(makeQ({ media: { kind: 'youtube' } })).ok).toBe(false);
    const bad = validateQuestion(makeQ({ media: { kind: 'youtube', youtubeId: 'abc12345678', start: 30, end: 10 } }));
    expect(bad.ok).toBe(false);
    expect(bad.errors.join(' ')).toContain('позже');
  });
});

describe('validateBank', () => {
  it('ловит дубли id', () => {
    const raw = { questions: [makeQ(), makeQ()] };
    const res = validateBank(raw);
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('повторяется');
  });

  it('пустой банк не проходит', () => {
    expect(validateBank({ questions: [] }).ok).toBe(false);
  });

  it('встроенный банк вопросов валиден и соответствует контракту', () => {
    const raw = JSON.parse(readFileSync(new URL('../public/questions/questions.json', import.meta.url), 'utf8')) as unknown;
    const res = validateBank(raw);
    expect(res.ok).toBe(true);
    const bank = res.bank as Bank;
    expect(bank.questions).toHaveLength(30);
    const byKind = bank.questions.reduce<Record<string, number>>((acc, q) => {
      acc[q.media.kind] = (acc[q.media.kind] ?? 0) + 1;
      return acc;
    }, {});
    expect(byKind.image).toBe(8);
    expect(byKind.youtube).toBe(5);
    expect(byKind.audio).toBe(5);
    expect(byKind.none).toBe(12);
  });

  it('все медиа-файлы вопросов присутствуют в public/', () => {
    const raw = JSON.parse(readFileSync(new URL('../public/questions/questions.json', import.meta.url), 'utf8')) as Bank;
    for (const q of raw.questions) {
      if (q.media.kind === 'image' || q.media.kind === 'audio') {
        const path = new URL(`../public/${q.media.src}`, import.meta.url);
        expect(() => readFileSync(path)).not.toThrow();
      }
      if (q.media.kind === 'youtube') {
        expect(q.media.youtubeId).toMatch(/^[A-Za-z0-9_-]{11}$/);
        expect(q.media.end).toBeGreaterThan(q.media.start ?? 0);
      }
    }
  });
});

describe('shuffleQuestion', () => {
  it('сохраняет правильный ответ при перемешивании', () => {
    const q = makeQ({ correct: 1 });
    for (let seed = 0; seed < 20; seed++) {
      const mixed = shuffleQuestion(q, () => (seed + 1) / 21);
      expect(mixed.options[mixed.correct]).toBe('B');
      expect([...mixed.options].sort()).toEqual(['A', 'B', 'C', 'D']);
    }
  });
});

describe('helper-функции', () => {
  it('assetUrl уважает base и не трогает абсолютные ссылки', () => {
    expect(assetUrl('media/a.jpg', '/new-year-quiz/')).toBe('/new-year-quiz/media/a.jpg');
    expect(assetUrl('/media/a.jpg', '/new-year-quiz/')).toBe('/new-year-quiz/media/a.jpg');
    expect(assetUrl('https://example.com/a.jpg', '/new-year-quiz/')).toBe('https://example.com/a.jpg');
  });

  it('nextQuestionId продолжает нумерацию', () => {
    expect(nextQuestionId([makeQ({ id: 'q01' }), makeQ({ id: 'q07' })])).toBe('q08');
    expect(nextQuestionId([])).toBe('q01');
  });

  it('questionTypeLabel говорит на русском', () => {
    expect(questionTypeLabel(makeQ({ media: { kind: 'youtube', youtubeId: 'abc12345678' } }))).toBe('Видео');
    expect(questionTypeLabel(makeQ())).toBe('Текст');
  });
});

describe('код комнаты', () => {
  it('всегда шесть цифр', () => {
    for (let i = 0; i < 50; i++) {
      const code = makeRoomCode();
      expect(code).toHaveLength(CODE_LENGTH);
      expect(code).toMatch(/^\d{6}$/);
    }
  });

  it('normalizeCode режет мусор и лишние символы', () => {
    expect(normalizeCode(' 12-34 56 78')).toBe('123456');
    expect(normalizeCode('abc')).toBe('');
    expect(isCompleteCode('123456')).toBe(true);
    expect(isCompleteCode('12345')).toBe(false);
  });
});
