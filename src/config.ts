/**
 * Ключи Supabase для синхронизации комнат (Realtime: broadcast + presence).
 * Оба значения публичны по своей природе: publishable key даёт доступ только к
 * публичным Realtime-каналам, таблиц в проекте нет.
 * Проект: kepo4ka's Org / new-year-quiz (Free). Проект засыпает после недели
 * простоя — перед игрой его нужно разбудить кнопкой Restore в дашборде.
 */
export const SUPABASE_URL = 'https://aarcfmweewfnydjtcwtw.supabase.co';
/** Публичный ключ: подойдёт и publishable (sb_publishable_...), и legacy anon. */
export const SUPABASE_ANON_KEY = 'sb_publishable_MlL58AjHtpqVPgdz6BJigg_57b_hy1X';
