export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function qs<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T {
  const node = root.querySelector<T>(sel);
  if (!node) throw new Error(`Элемент не найден: ${sel}`);
  return node;
}

export function qsa<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(sel));
}

/** Делегированный обработчик кликов: ищем ближайший элемент с data-action. */
export function onClickAction(root: HTMLElement, handler: (action: string, el: HTMLElement, event: MouseEvent) => void): () => void {
  const listener = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const el = target?.closest<HTMLElement>('[data-action]');
    if (!el || !root.contains(el)) return;
    handler(el.dataset.action ?? '', el, event);
  };
  root.addEventListener('click', listener);
  return () => root.removeEventListener('click', listener);
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function fmtScore(n: number): string {
  return Math.round(n).toLocaleString('ru-RU');
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function uid(prefix = 'p'): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rnd}`;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
