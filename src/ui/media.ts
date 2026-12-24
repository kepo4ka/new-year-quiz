import { assetUrl } from '../core/questions';
import type { Media } from '../core/types';
import { youtubeEmbedUrl } from '../core/youtube';
import { esc } from './dom';

export interface MediaOptions {
  autoplay?: boolean;
  /** Компактный вид для карточек админки. */
  compact?: boolean;
}

/** Разметка медиа-блока вопроса: фото, YouTube-отрезок или аудио. */
export function mediaHtml(media: Media, opts: MediaOptions = {}): string {
  const autoplay = opts.autoplay ?? true;
  const cls = `nyq-media nyq-media--${media.kind}${opts.compact ? ' nyq-media--compact' : ''}`;
  switch (media.kind) {
    case 'image': {
      if (!media.src) return '';
      return (
        `<figure class="${cls}">` +
        `<img src="${esc(assetUrl(media.src))}" alt="" decoding="async" draggable="false">` +
        `</figure>`
      );
    }
    case 'youtube': {
      if (!media.youtubeId) return '';
      const url = youtubeEmbedUrl(media.youtubeId, media.start, media.end, autoplay);
      return (
        `<figure class="${cls}">` +
        `<div class="nyq-media__frame">` +
        `<iframe src="${esc(url)}" title="Видео-вопрос" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe>` +
        `</div>` +
        `</figure>`
      );
    }
    case 'audio': {
      if (!media.src) return '';
      return (
        `<figure class="${cls}">` +
        `<div class="nyq-media__audio">` +
        `<span class="nyq-media__note" aria-hidden="true">♫</span>` +
        `<audio src="${esc(assetUrl(media.src))}" ${autoplay ? 'autoplay' : ''} controls preload="auto" playsinline></audio>` +
        `</div>` +
        `</figure>`
      );
    }
    default:
      return '';
  }
}

/** Подпись с правильным ответом для раскрытия и результата. */
export function answerLine(text: string): string {
  return `<p class="nyq-answer-line"><span class="nyq-answer-line__label">Верный ответ:</span> ${esc(text)}</p>`;
}
