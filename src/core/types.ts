export type MediaKind = 'none' | 'image' | 'youtube' | 'audio';

export interface Media {
  kind: MediaKind;
  /** Для image/audio: путь в public/media или абсолютный URL. */
  src?: string;
  /** Для youtube: 11-символьный id ролика. */
  youtubeId?: string;
  /** Для youtube: начало и конец отрезка в секундах. */
  start?: number;
  end?: number;
  credit?: string;
}

export interface Question {
  id: string;
  prompt: string;
  media: Media;
  options: string[];
  correct: number;
  timeLimit: number;
  explanation?: string;
  enabled?: boolean;
}

export interface Bank {
  meta: { title: string; version: number };
  questions: Question[];
}

/** Вопрос в том виде, в каком его видит игрок: без правильного ответа. */
export interface PublicQuestion {
  id: string;
  prompt: string;
  media: Media;
  options: string[];
  timeLimit: number;
}

export interface PlayerInfo {
  id: string;
  nickname: string;
  avatar: string;
  score: number;
  online?: boolean;
}

export interface ScoreRow {
  id: string;
  nickname: string;
  avatar: string;
  score: number;
  delta: number;
  rank: number;
}

export type Phase = 'lobby' | 'countdown' | 'question' | 'reveal' | 'leaderboard' | 'podium' | 'closed';

/** Сообщения ведущий -> все. */
export interface LobbyMsg {
  to?: string;
  players: PlayerInfo[];
  total: number;
  title: string;
  code: string;
  /** Фаза комнаты у ведущего: игрок возвращается в лобби только если там действительно лобби. */
  phase: string;
}
export interface CountdownMsg {
  index: number;
  total: number;
  endsAt: number;
  phase: 'countdown';
  /** Монотонный номер фазы: игрок игнорирует устаревшие сообщения. */
  seq?: number;
}
export interface QuestionMsg {
  phase: 'question';
  index: number;
  total: number;
  question: PublicQuestion;
  endsAt: number;
  seq?: number;
}
export interface RevealMsg {
  to?: string;
  index: number;
  correct: number;
  correctText: string;
  explanation?: string;
  counts: number[];
  scores: ScoreRow[];
  mediaCredit?: string;
  seq?: number;
}
export interface LeaderboardMsg {
  to?: string;
  index: number;
  total: number;
  scores: ScoreRow[];
  seq?: number;
}
export interface PodiumMsg {
  to?: string;
  scores: ScoreRow[];
  seq?: number;
}
export interface ClosedMsg {
  reason: string;
}
/** Ведущий шлёт раз в ~2 с: игрок видит, что связь жива, и замечает пропуск фазы. */
export interface TickMsg {
  seq: number;
  ts: number;
}

/** Сообщение фазы от ведущего: отсчёт или вопрос. `to` — адресная доставка одному игроку. */
export type StateMsg = (CountdownMsg | QuestionMsg) & { to?: string };

export interface ClosedMsgWithTo extends ClosedMsg {
  to?: string;
}

/** Сообщения игрок -> ведущий. */
export interface JoinMsg {
  id: string;
  nickname: string;
  avatar: string;
}
/** Игрок потерял событие (свернул вкладку, моргнула сеть) и просит текущее состояние. */
export interface SyncMsg {
  id: string;
  nickname?: string;
  avatar?: string;
}
export interface AnswerMsg {
  id: string;
  index: number;
  option: number;
  elapsed: number;
}

