export interface YouTubeRef {
  id: string;
  start?: number;
  end?: number;
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const URL_ID_RE = /(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/;

/** Разбирает id ролика из ссылки любого вида (watch, youtu.be, embed, shorts) или из голого id. */
export function parseYouTubeId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (ID_RE.test(value)) return value;
  const match = URL_ID_RE.exec(value);
  return match ? match[1] : null;
}

/** Достаёт тайм-код из `?t=90`, `&t=1m30s`, `&start=90`. */
export function parseTimeParam(input: string, param: 't' | 'start' | 'end'): number | null {
  const re = new RegExp(`[?&#]${param}=([0-9hms]+)`);
  const match = re.exec(input);
  if (!match) return null;
  return parseClock(match[1]);
}

/** `90`, `1m30s`, `1h2m3s` -> секунды. */
export function parseClock(raw: string): number | null {
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** Полный разбор ссылки: id + start/end, если они есть в самой ссылке. */
export function parseYouTubeLink(input: string): YouTubeRef | null {
  const id = parseYouTubeId(input);
  if (!id) return null;
  const start = parseTimeParam(input, 't') ?? parseTimeParam(input, 'start');
  const end = parseTimeParam(input, 'end');
  const ref: YouTubeRef = { id };
  if (start !== null) ref.start = start;
  if (end !== null) ref.end = end;
  return ref;
}

/** URL для встраивания без cookie и с отрезком start/end. */
export function youtubeEmbedUrl(id: string, start?: number, end?: number, autoplay = true): string {
  const params = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' });
  if (autoplay) params.set('autoplay', '1');
  if (typeof start === 'number' && start > 0) params.set('start', String(Math.floor(start)));
  if (typeof end === 'number' && end > 0) params.set('end', String(Math.floor(end)));
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
}
