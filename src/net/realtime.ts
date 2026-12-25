import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';

export type ChannelStatus = 'connecting' | 'joined' | 'error' | 'closed';

export interface RoomIdentity {
  role: 'host' | 'player';
  id?: string;
  nickname?: string;
  avatar?: string;
}

/** Настроены ли ключи Supabase (см. src/config.ts). */
export function isRealtimeConfigured(): boolean {
  return (
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(SUPABASE_URL) &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes('YOUR_')
  );
}

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

/**
 * Жёстко пересоздать WebSocket клиента. Полумёртвое соединение (readyState open,
 * но пакеты не ходят) иначе живёт до heartbeat-таймаута supabase-js — до 50 секунд.
 */
export async function resetRealtimeSocket(): Promise<void> {
  if (!client) return;
  try {
    await client.realtime.disconnect();
  } catch {
    /* сокет уже закрыт */
  }
}

/** События канала комнаты: одни шлёт ведущий, другие — игроки. */
export const HOST_EVENTS = ['lobby', 'state', 'reveal', 'leaderboard', 'podium', 'closed', 'tick'] as const;
export const PLAYER_EVENTS = ['join', 'answer', 'sync'] as const;

type Listener = (payload: unknown) => void;

/** Общий контракт транспорта комнаты: одинаков для Supabase и локального режима. */
export interface RoomTransport {
  readonly code: string;
  readonly status: ChannelStatus;
  onStatus(cb: (status: ChannelStatus) => void): () => void;
  on<T = unknown>(event: string, cb: (payload: T) => void): () => void;
  onPresence(cb: (metas: RoomIdentity[]) => void): () => void;
  connect(): Promise<void>;
  track(identity: RoomIdentity): Promise<unknown>;
  send(event: string, payload: unknown): void;
  /**
   * Отправка с подтверждением сервера: true — сервер принял сообщение за timeoutMs,
   * false — канал не подключён или подтверждение не пришло (связь умерла, пора переподключаться).
   */
  sendAck(event: string, payload: unknown, timeoutMs?: number): Promise<boolean>;
  leave(): void;
}

/**
 * Канал комнаты поверх Supabase Realtime: broadcast для сообщений, presence для ростера.
 * Таблиц в БД нет, состояние игры живёт в браузере ведущего.
 */
export class RoomChannel implements RoomTransport {
  private channel: RealtimeChannel;
  private listeners = new Map<string, Set<Listener>>();
  private presenceListeners = new Set<(metas: RoomIdentity[]) => void>();
  private statusListeners = new Set<(status: ChannelStatus) => void>();
  private _status: ChannelStatus = 'connecting';
  private left = false;

  constructor(
    public readonly code: string,
    private identity: RoomIdentity,
  ) {
    const key = identity.role === 'host' ? 'host' : `p_${identity.id}`;
    const ch = getClient().channel(`quiz:${code}`, {
      config: {
        // ack: true — сервер подтверждает каждую рассылку; по этому подтверждению ловим мёртвую связь
        broadcast: { self: false, ack: true },
        presence: { key },
      },
    });
    this.channel = ch;

    const events = [...HOST_EVENTS, ...PLAYER_EVENTS];
    for (const event of events) {
      ch.on('broadcast', { event }, (message) => {
        const payload = (message as { payload?: unknown }).payload;
        this.emit(event, payload);
      });
    }

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState() as Record<string, unknown[]>;
      const metas: RoomIdentity[] = [];
      for (const entries of Object.values(state)) {
        for (const meta of entries) {
          const m = meta as Partial<RoomIdentity>;
          if (m && (m.role === 'host' || m.role === 'player')) metas.push(m as RoomIdentity);
        }
      }
      for (const cb of this.presenceListeners) cb(metas);
    });
  }

  get status(): ChannelStatus {
    return this._status;
  }

  onStatus(cb: (status: ChannelStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this._status);
    return () => this.statusListeners.delete(cb);
  }

  on<T = unknown>(event: string, cb: (payload: T) => void): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const listener: Listener = (payload) => cb(payload as T);
    set.add(listener);
    return () => set?.delete(listener);
  }

  onPresence(cb: (metas: RoomIdentity[]) => void): () => void {
    this.presenceListeners.add(cb);
    return () => this.presenceListeners.delete(cb);
  }

  private emit(event: string, payload: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of [...set]) {
      try {
        cb(payload);
      } catch (error) {
        console.error(`Ошибка обработчика ${event}`, error);
      }
    }
  }

  private setStatus(status: ChannelStatus): void {
    if (this._status === status) return;
    this._status = status;
    for (const cb of [...this.statusListeners]) cb(status);
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      this.channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.setStatus('joined');
          void this.channel.track(this.identity).catch(() => undefined);
          if (!settled) {
            settled = true;
            resolve();
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.setStatus('error');
          if (!settled) {
            settled = true;
            reject(new Error(status === 'TIMED_OUT' ? 'Сервер не отвечает' : 'Ошибка канала связи'));
          }
        } else if (status === 'CLOSED') {
          this.setStatus('closed');
        }
      });
    });
  }

  /** Обновить данные presence (ник/аватар после переподключения). */
  track(identity: RoomIdentity): Promise<unknown> {
    this.identity = identity;
    return this.channel.track(identity);
  }

  send(event: string, payload: unknown): void {
    if (this.left) return;
    try {
      void this.channel.send({ type: 'broadcast', event, payload });
    } catch (error) {
      console.error('Не удалось отправить', event, error);
    }
  }

  sendAck(event: string, payload: unknown, timeoutMs = 2500): Promise<boolean> {
    if (this.left || this._status !== 'joined') return Promise.resolve(false);
    try {
      const res = this.channel.send({ type: 'broadcast', event, payload }, { timeout: timeoutMs }) as unknown as Promise<string>;
      return Promise.resolve(res).then(
        (status) => status === 'ok',
        () => false,
      );
    } catch {
      return Promise.resolve(false);
    }
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    this.setStatus('closed');
    try {
      void getClient().removeChannel(this.channel);
    } catch {
      /* уже закрыт */
    }
  }
}

/**
 * Локальный транспорт: комнаты работают между вкладками одного браузера через BroadcastChannel.
 * Нужен, чтобы играть и проверять сценарий без ключей Supabase; телефоны так не подключатся.
 */
export class LocalChannel implements RoomTransport {
  private channel: BroadcastChannel | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private presenceListeners = new Set<(metas: RoomIdentity[]) => void>();
  private statusListeners = new Set<(status: ChannelStatus) => void>();
  private identity: RoomIdentity;
  private peers = new Map<string, { meta: RoomIdentity; seen: number }>();
  private timer: number | null = null;
  private _status: ChannelStatus = 'connecting';
  private closed = false;
  private readonly selfKey: string;
  private readonly onPageHide = () => this.sayBye();

  constructor(
    public readonly code: string,
    identity: RoomIdentity,
  ) {
    this.identity = identity;
    this.selfKey = identity.role === 'host' ? 'host' : `p_${identity.id}`;
  }

  get status(): ChannelStatus {
    return this._status;
  }

  onStatus(cb: (status: ChannelStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this._status);
    return () => this.statusListeners.delete(cb);
  }

  on<T = unknown>(event: string, cb: (payload: T) => void): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const listener: Listener = (payload) => cb(payload as T);
    set.add(listener);
    return () => set?.delete(listener);
  }

  onPresence(cb: (metas: RoomIdentity[]) => void): () => void {
    this.presenceListeners.add(cb);
    return () => this.presenceListeners.delete(cb);
  }

  private emit(event: string, payload: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const cb of [...set]) {
      try {
        cb(payload);
      } catch (error) {
        console.error(`Ошибка обработчика ${event}`, error);
      }
    }
  }

  private setStatus(status: ChannelStatus): void {
    if (this._status === status) return;
    this._status = status;
    for (const cb of [...this.statusListeners]) cb(status);
  }

  private emitPresence(): void {
    const metas = [...this.peers.values()].map((p) => p.meta);
    for (const cb of [...this.presenceListeners]) cb(metas);
  }

  private beat(): void {
    this.channel?.postMessage({ event: '__presence', key: this.selfKey, meta: this.identity, from: this.selfKey });
  }

  private sayBye(): void {
    this.channel?.postMessage({ event: '__bye', key: this.selfKey, from: this.selfKey });
  }

  private prune(): void {
    const now = Date.now();
    let changed = false;
    for (const [key, peer] of this.peers) {
      if (now - peer.seen > 6000) {
        this.peers.delete(key);
        changed = true;
      }
    }
    if (changed) this.emitPresence();
  }

  connect(): Promise<void> {
    try {
      this.channel = new BroadcastChannel(`nyq-room:${this.code}`);
    } catch (error) {
      this.setStatus('error');
      return Promise.reject(error);
    }
    this.channel.onmessage = (event: MessageEvent) => {
      const msg = event.data as { event?: string; payload?: unknown; from?: string; key?: string; meta?: RoomIdentity } | null;
      if (!msg || typeof msg.event !== 'string') return;
      if (msg.event === '__presence') {
        if (!msg.key || !msg.meta || msg.key === this.selfKey) return;
        const known = this.peers.get(msg.key);
        this.peers.set(msg.key, { meta: msg.meta, seen: Date.now() });
        if (!known || JSON.stringify(known.meta) !== JSON.stringify(msg.meta)) this.emitPresence();
        return;
      }
      if (msg.event === '__bye') {
        if (msg.key && this.peers.delete(msg.key)) this.emitPresence();
        return;
      }
      if (msg.from === this.selfKey) return;
      this.emit(msg.event, msg.payload);
    };
    this.setStatus('joined');
    this.timer = window.setInterval(() => {
      this.beat();
      this.prune();
    }, 1500);
    window.addEventListener('pagehide', this.onPageHide);
    this.beat();
    return Promise.resolve();
  }

  track(identity: RoomIdentity): Promise<unknown> {
    this.identity = identity;
    this.beat();
    return Promise.resolve('ok');
  }

  send(event: string, payload: unknown): void {
    if (this.closed || !this.channel) return;
    this.channel.postMessage({ event, payload, from: this.selfKey });
  }

  sendAck(event: string, payload: unknown): Promise<boolean> {
    if (this.closed || !this.channel) return Promise.resolve(false);
    this.channel.postMessage({ event, payload, from: this.selfKey });
    return Promise.resolve(true);
  }

  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.sayBye();
    if (this.timer !== null) window.clearInterval(this.timer);
    window.removeEventListener('pagehide', this.onPageHide);
    try {
      this.channel?.close();
    } catch {
      /* уже закрыт */
    }
    this.channel = null;
    this.setStatus('closed');
  }
}

/**
 * Комната: Supabase, если ключи вписаны в src/config.ts, иначе локальный режим
 * (вкладки одного браузера).
 */
export function createRoomChannel(code: string, identity: RoomIdentity): RoomTransport {
  return isRealtimeConfigured() ? new RoomChannel(code, identity) : new LocalChannel(code, identity);
}
