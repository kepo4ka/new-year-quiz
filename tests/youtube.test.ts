import { describe, expect, it } from 'vitest';
import { parseClock, parseTimeParam, parseYouTubeId, parseYouTubeLink, youtubeEmbedUrl } from '../src/core/youtube';

describe('parseYouTubeId', () => {
  it('понимает все формы ссылок и голый id', () => {
    expect(parseYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('отбраковывает мусор', () => {
    expect(parseYouTubeId('')).toBeNull();
    expect(parseYouTubeId('https://example.com/video')).toBeNull();
    expect(parseYouTubeId('too-short')).toBeNull();
  });
});

describe('временные метки', () => {
  it('parseClock понимает секунды и часы-минуты', () => {
    expect(parseClock('90')).toBe(90);
    expect(parseClock('1m30s')).toBe(90);
    expect(parseClock('1h2m3s')).toBe(3723);
    expect(parseClock('abc')).toBeNull();
  });

  it('parseTimeParam вытаскивает t и start', () => {
    expect(parseTimeParam('https://youtu.be/x?t=45', 't')).toBe(45);
    expect(parseTimeParam('https://youtu.be/x&t=1m5s', 't')).toBe(65);
    expect(parseTimeParam('https://youtu.be/x?start=10&end=20', 'end')).toBe(20);
    expect(parseTimeParam('https://youtu.be/x', 't')).toBeNull();
  });
});

describe('parseYouTubeLink', () => {
  it('собирает id и отрезок', () => {
    expect(parseYouTubeLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12&end=30')).toEqual({ id: 'dQw4w9WgXcQ', start: 12, end: 30 });
    expect(parseYouTubeLink('https://youtu.be/dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ' });
    expect(parseYouTubeLink('nope')).toBeNull();
  });
});

describe('youtubeEmbedUrl', () => {
  it('собирает nocookie-ссылку с границами', () => {
    const url = youtubeEmbedUrl('abc12345678', 5, 20);
    expect(url.startsWith('https://www.youtube-nocookie.com/embed/abc12345678?')).toBe(true);
    expect(url).toContain('start=5');
    expect(url).toContain('end=20');
    expect(url).toContain('autoplay=1');
  });

  it('выключает автоплей по флагу', () => {
    expect(youtubeEmbedUrl('abc12345678', 0, 0, false)).not.toContain('autoplay=1');
    expect(youtubeEmbedUrl('abc12345678', 0, 0, false)).not.toContain('start=');
  });
});
