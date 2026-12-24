import { describe, expect, it } from 'vitest';
import { POINTS_MAX, POINTS_MIN, pointsFor, rankPlayers } from '../src/core/scoring';
import type { PlayerInfo } from '../src/core/types';

describe('pointsFor', () => {
  it('даёт максимум за мгновенный ответ', () => {
    expect(pointsFor(0, 20000)).toBe(POINTS_MAX);
  });

  it('даёт минимум на последней миллисекунде', () => {
    expect(pointsFor(19999, 20000)).toBe(POINTS_MIN);
    expect(pointsFor(20000, 20000)).toBe(0);
  });

  it('линейно убывает между крайними значениями', () => {
    expect(pointsFor(10000, 20000)).toBe(750);
    expect(pointsFor(5000, 20000)).toBe(875);
  });

  it('не уходит в минус и не падает на некорректных данных', () => {
    expect(pointsFor(-500, 20000)).toBe(POINTS_MAX);
    expect(pointsFor(5000, 0)).toBe(0);
    expect(pointsFor(Number.NaN, 20000)).toBe(0);
    expect(pointsFor(30000, 20000)).toBe(0);
  });
});

describe('rankPlayers', () => {
  const p = (id: string, score: number): PlayerInfo => ({ id, nickname: id, avatar: '❄️', score });

  it('сортирует по очкам и делит места при равенстве', () => {
    const rows = rankPlayers([p('a', 500), p('b', 900), p('c', 500)]);
    expect(rows.map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 2]);
  });

  it('подставляет дельту из карты', () => {
    const rows = rankPlayers([p('a', 900)], new Map([['a', 850]]));
    expect(rows[0].delta).toBe(850);
  });
});
