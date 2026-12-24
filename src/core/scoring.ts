import type { PlayerInfo, ScoreRow } from './types';

export const POINTS_MAX = 1000;
export const POINTS_MIN = 500;

/** Классический скоринг: верно и быстро = 1000, верно на последней секунде = 500, неверно/просрочено = 0. */
export function pointsFor(elapsedMs: number, limitMs: number): number {
  if (!(limitMs > 0) || !Number.isFinite(elapsedMs)) return 0;
  if (elapsedMs >= limitMs) return 0;
  const clamped = Math.max(0, elapsedMs);
  return Math.round(POINTS_MIN + (POINTS_MAX - POINTS_MIN) * (1 - clamped / limitMs));
}

/** Ранжирование по очкам; при равенстве порядок сохраняется (ранг делится). */
export function rankPlayers(players: PlayerInfo[], deltas: Map<string, number> = new Map()): ScoreRow[] {
  const sorted = [...players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, 'ru'));
  let lastScore = Number.NaN;
  let lastRank = 0;
  return sorted.map((p, i) => {
    const rank = p.score === lastScore ? lastRank : i + 1;
    lastScore = p.score;
    lastRank = rank;
    return {
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      delta: deltas.get(p.id) ?? 0,
      rank,
    };
  });
}
