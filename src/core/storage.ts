export const KEYS = {
  draft: 'nyq.admin.questions.v1',
  gh: 'nyq.admin.github.v1',
  player: 'nyq.player.v1',
  settings: 'nyq.settings.v1',
  bankCache: 'nyq.bank.cache.v1',
} as const;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* приватный режим — молча игнорируем */
  }
}

export interface Settings {
  muted: boolean;
}

export function loadSettings(): Settings {
  return { muted: false, ...readJson<Partial<Settings>>(KEYS.settings, {}) };
}

export function saveSettings(s: Settings): void {
  writeJson(KEYS.settings, s);
}
