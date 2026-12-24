/**
 * Ключи Supabase для синхронизации комнат (Realtime: broadcast + presence).
 * Оба значения публичны по своей природе: anon key даёт доступ только к
 * публичным Realtime-каналам, таблиц в проекте нет.
 * Пока строки не заполнены, мультиплеер выключен, соло-режим и админка работают.
 */
export const SUPABASE_URL = 'YOUR_SUPABASE_URL';
export const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
