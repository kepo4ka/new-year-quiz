import { clearDraft, loadBank, saveDraft } from '../core/bank';
import { emptyQuestion, nextQuestionId, questionTypeLabel, validateBank, validateQuestion } from '../core/questions';
import { parseYouTubeLink } from '../core/youtube';
import { KEYS, readJson, writeJson } from '../core/storage';
import type { Bank, Media, MediaKind, Question } from '../core/types';
import { esc, onClickAction } from '../ui/dom';
import { mediaHtml } from '../ui/media';
import { shapeSvg } from '../ui/shapes';

interface GhSettings {
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
}

const GH_DEFAULTS: GhSettings = {
  owner: 'kepo4ka',
  repo: 'new-year-quiz',
  branch: 'main',
  path: 'public/questions/questions.json',
  token: '',
};

type View = 'loading' | 'list' | 'editor' | 'publish';

export function mountAdmin(root: HTMLElement, params: URLSearchParams): () => void {
  let view: View = 'loading';
  let bank: Bank = { meta: { title: 'Новогодний квиз', version: 1 }, questions: [] };
  let source: 'draft' | 'bundled' = 'bundled';
  let editing: Question | null = null;
  let editingIndex = -1;
  let gh: GhSettings = { ...GH_DEFAULTS, ...readJson<Partial<GhSettings>>(KEYS.gh, {}) };
  let publishStatus: { kind: 'idle' | 'busy' | 'ok' | 'err'; text: string; url?: string } = { kind: 'idle', text: '' };
  let closed = false;

  function topbar(title: string, backAction?: string): string {
    return `<header class="nyq-topbar">
      ${backAction ? `<button class="nyq-link nyq-link--btn" data-action="${backAction}">← Назад</button>` : `<a class="nyq-link" href="#/">← На главную</a>`}
      <span class="nyq-brand">🎄 ${esc(title)}</span>
    </header>`;
  }

  function showToast(kind: 'ok' | 'err', text: string): void {
    let el = root.querySelector<HTMLElement>('.nyq-toast');
    if (!el) {
      root.insertAdjacentHTML('beforeend', '<div class="nyq-toast" role="status"></div>');
      el = root.querySelector<HTMLElement>('.nyq-toast');
    }
    if (!el) return;
    el.className = `nyq-toast nyq-toast--${kind}`;
    el.textContent = text;
    window.setTimeout(() => {
      root.querySelector('.nyq-toast')?.remove();
    }, 4200);
  }

  function persist(): boolean {
    const check = validateBank(bank);
    if (!check.ok) {
      showToast('err', `Черновик не сохранён: ${check.errors[0]}`);
      return false;
    }
    bank.meta.version = (bank.meta.version || 1) + 1;
    const saved = saveDraft(bank);
    if (saved) source = 'draft';
    return saved;
  }

  /* ---------- список ---------- */

  function render(): void {
    if (closed) return;
    if (view === 'loading') {
      root.innerHTML = `<section class="nyq-admin">${topbar('Админка вопросов')}
        <div class="nyq-host__loading"><span class="nyq-spinner" aria-hidden="true"></span><p>Загружаем банк вопросов…</p></div>
      </section>`;
      return;
    }
    if (view === 'editor') {
      renderEditor();
      return;
    }
    if (view === 'publish') {
      renderPublish();
      return;
    }
    renderList();
  }

  function renderList(): void {
    view = 'list';
    const total = bank.questions.length;
    const enabled = bank.questions.filter((q) => q.enabled !== false).length;
    const check = validateBank(bank);
    const rows = bank.questions
      .map((q, i) => {
        const isOff = q.enabled === false;
        return `<li class="nyq-admin-item${isOff ? ' is-off' : ''}">
          <span class="nyq-admin-item__num">${i + 1}</span>
          <span class="nyq-admin-item__type nyq-admin-item__type--${q.media.kind}">${esc(questionTypeLabel(q))}</span>
          <button class="nyq-admin-item__prompt" data-action="admin-edit" data-index="${i}" title="Редактировать">${esc(q.prompt || 'Без текста')}</button>
          <span class="nyq-admin-item__meta">${q.timeLimit} с · ${q.options.length} вар.</span>
          <span class="nyq-admin-item__actions">
            <button class="nyq-iconbtn" data-action="admin-up" data-index="${i}" title="Выше" aria-label="Переместить выше" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="nyq-iconbtn" data-action="admin-down" data-index="${i}" title="Ниже" aria-label="Переместить ниже" ${i === total - 1 ? 'disabled' : ''}>↓</button>
            <button class="nyq-iconbtn" data-action="admin-toggle" data-index="${i}" title="${isOff ? 'Включить' : 'Выключить'}" aria-pressed="${!isOff}">${isOff ? '○' : '●'}</button>
            <button class="nyq-iconbtn" data-action="admin-duplicate" data-index="${i}" title="Дублировать" aria-label="Дублировать">⧉</button>
            <button class="nyq-iconbtn nyq-iconbtn--danger" data-action="admin-delete" data-index="${i}" title="Удалить" aria-label="Удалить">✕</button>
          </span>
        </li>`;
      })
      .join('');

    root.innerHTML = `<section class="nyq-admin">
      ${topbar('Админка вопросов')}
      <div class="nyq-admin__bar">
        <div class="nyq-admin__stats">
          <span class="nyq-chip">${total} ${total === 1 ? 'вопрос' : total < 5 ? 'вопроса' : 'вопросов'}</span>
          <span class="nyq-chip nyq-chip--ok">${enabled} в игре</span>
          <span class="nyq-chip${source === 'draft' ? ' nyq-chip--gold' : ''}">${source === 'draft' ? 'черновик браузера' : 'встроенный банк'}</span>
        </div>
        <div class="nyq-admin__buttons">
          <button class="nyq-btn nyq-btn--primary" data-action="admin-new">+ Новый вопрос</button>
          <button class="nyq-btn nyq-btn--ghost" data-action="admin-export">Экспорт JSON</button>
          <button class="nyq-btn nyq-btn--ghost" data-action="admin-import">Импорт JSON</button>
          <button class="nyq-btn nyq-btn--gold" data-action="admin-publish-open">Опубликовать в GitHub</button>
          <a class="nyq-btn nyq-btn--ghost" href="#/solo">Прогон</a>
          <button class="nyq-btn nyq-btn--ghost" data-action="admin-reset">Сбросить</button>
        </div>
      </div>
      ${check.ok ? '' : `<div class="nyq-note nyq-note--warn"><b>Проверка банка:</b> ${esc(check.errors.slice(0, 3).join('; '))}</div>`}
      <p class="nyq-admin__hint">Правки сохраняются в этом браузере (localStorage). Чтобы их увидели гости, нажмите «Опубликовать в GitHub» — коммит уйдёт в <code>questions.json</code>, Pages пересоберётся за минуту.</p>
      <ol class="nyq-admin-list">${rows || '<li class="nyq-muted">Вопросов пока нет — нажмите «Новый вопрос».</li>'}</ol>
      <input type="file" id="admin-import-file" accept=".json,application/json" hidden>
    </section>`;

    const fileInput = root.querySelector<HTMLInputElement>('#admin-import-file');
    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) void importFile(file);
    });
  }

  async function importFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const json: unknown = JSON.parse(text);
      const check = validateBank(json);
      if (!check.ok || !check.bank) throw new Error(check.errors[0] ?? 'Не получилось разобрать файл');
      bank = check.bank;
      source = 'draft';
      const saved = saveDraft(bank);
      showToast(saved ? 'ok' : 'err', saved ? `Импортировано вопросов: ${bank.questions.length}` : 'Импорт не сохранился в localStorage');
      render();
    } catch (error) {
      showToast('err', error instanceof Error ? error.message : String(error));
    }
  }

  function moveQuestion(index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= bank.questions.length) return;
    const [item] = bank.questions.splice(index, 1);
    bank.questions.splice(target, 0, item);
    persist();
    renderList();
  }

  /* ---------- редактор ---------- */

  function mediaFieldsHtml(media: Media): string {
    if (media.kind === 'none') {
      return `<p class="nyq-muted">Текстовый вопрос — медиа не нужно.</p>`;
    }
    const credit = `<label class="nyq-field"><span class="nyq-field__label">Источник и лицензия (для CREDITS.md)</span>
        <input class="nyq-input" id="ed-credit" value="${esc(media.credit ?? '')}" placeholder="Wikimedia Commons, CC BY-SA 4.0"></label>`;
    if (media.kind === 'image' || media.kind === 'audio') {
      const placeholder = media.kind === 'image' ? 'media/q01.jpg' : 'media/q02.mp3';
      return `<label class="nyq-field"><span class="nyq-field__label">Файл: путь в public/media или https-ссылка</span>
          <input class="nyq-input" id="ed-src" value="${esc(media.src ?? '')}" placeholder="${placeholder}"></label>${credit}`;
    }
    return `<div class="nyq-editor__row nyq-editor__row--yt">
        <label class="nyq-field nyq-field--grow"><span class="nyq-field__label">Ссылка YouTube или id</span>
          <input class="nyq-input" id="ed-yt" value="${esc(media.youtubeId ? `https://youtu.be/${media.youtubeId}` : '')}" placeholder="https://youtu.be/…"></label>
        <label class="nyq-field"><span class="nyq-field__label">Начало, с</span>
          <input class="nyq-input" id="ed-start" type="number" min="0" step="1" value="${media.start ?? ''}"></label>
        <label class="nyq-field"><span class="nyq-field__label">Конец, с</span>
          <input class="nyq-input" id="ed-end" type="number" min="0" step="1" value="${media.end ?? ''}"></label>
      </div>${credit}`;
  }

  function renderEditor(): void {
    const q = editing;
    if (!q) {
      view = 'list';
      renderList();
      return;
    }
    const hasOptions = q.options.some((o) => o.trim().length > 0);
    root.innerHTML = `<section class="nyq-admin nyq-admin--editor">
      ${topbar(editingIndex >= 0 ? `Вопрос ${editingIndex + 1}` : 'Новый вопрос', 'admin-cancel-edit')}
      <div class="nyq-card nyq-editor">
        <label class="nyq-field"><span class="nyq-field__label">Текст вопроса</span>
          <textarea class="nyq-input nyq-input--area" id="ed-prompt" rows="2" placeholder="Например: Что за фильм?">${esc(q.prompt)}</textarea></label>

        <label class="nyq-field"><span class="nyq-field__label">Тип медиа</span>
          <select class="nyq-input" id="ed-kind">
            <option value="none" ${q.media.kind === 'none' ? 'selected' : ''}>Без медиа — текстовый вопрос</option>
            <option value="image" ${q.media.kind === 'image' ? 'selected' : ''}>Фото — «что за фильм/предмет?»</option>
            <option value="youtube" ${q.media.kind === 'youtube' ? 'selected' : ''}>Видео — отрезок с YouTube</option>
            <option value="audio" ${q.media.kind === 'audio' ? 'selected' : ''}>Аудио — клип из файла</option>
          </select></label>

        <div id="ed-media-fields" class="nyq-editor__mediafields">${mediaFieldsHtml(q.media)}</div>
        <div class="nyq-editor__preview" id="ed-preview"></div>

        <fieldset class="nyq-editor__options">
          <legend class="nyq-field__label">Варианты ответа и правильный</legend>
          ${q.options
            .map(
              (opt, i) => `<div class="nyq-editor__opt">
                <input class="nyq-editor__radio-input" type="radio" name="ed-correct" id="ed-correct-${i}" value="${i}" ${q.correct === i ? 'checked' : ''}>
                <label class="nyq-editor__radio" for="ed-correct-${i}" title="Отметить правильным">✓</label>
                <span class="nyq-editor__shape nyq-editor__shape--${i}" aria-hidden="true">${shapeSvg(i)}</span>
                <input class="nyq-input" id="ed-opt-${i}" value="${esc(opt)}" placeholder="Вариант ${i + 1}">
              </div>`,
            )
            .join('')}
          <p class="nyq-editor__hint">Пустые варианты не попадут в вопрос, нужно от 2 до 4. Галочка слева отмечает правильный.</p>
        </fieldset>

        <div class="nyq-editor__row">
          <label class="nyq-field"><span class="nyq-field__label">Лимит времени, сек</span>
            <input class="nyq-input" id="ed-time" type="number" min="10" max="90" step="1" value="${q.timeLimit}"></label>
          <label class="nyq-field nyq-field--grow"><span class="nyq-field__label">Пояснение после ответа (необязательно)</span>
            <input class="nyq-input" id="ed-explain" value="${esc(q.explanation ?? '')}" placeholder="Фильм «Один дома», 1990"></label>
        </div>

        <div class="nyq-editor__actions">
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="admin-save-question">Сохранить вопрос</button>
          <button class="nyq-btn nyq-btn--ghost nyq-btn--xl" data-action="admin-cancel-edit">Отмена</button>
        </div>
      </div>
    </section>`;

    const box = root.querySelector<HTMLElement>('.nyq-editor');
    box?.addEventListener('input', onEditorInput);
    box?.addEventListener('change', onEditorChange);
    syncPreview();
    if (hasOptions) {
      const firstEmpty = q.options.findIndex((o) => !o.trim());
      if (firstEmpty >= 0) root.querySelector<HTMLInputElement>(`#ed-opt-${firstEmpty}`)?.focus();
    }
  }

  function readEditor(): void {
    if (!editing) return;
    const box = root.querySelector<HTMLElement>('.nyq-editor');
    if (!box) return;
    const val = (id: string): string => box.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`#${id}`)?.value ?? '';
    const kind = (val('ed-kind') || 'none') as MediaKind;
    const media: Media = { kind };

    if (kind === 'image' || kind === 'audio') {
      const src = val('ed-src').trim();
      if (src) media.src = src;
    }
    if (kind === 'youtube') {
      const ref = parseYouTubeLink(val('ed-yt'));
      if (ref) {
        media.youtubeId = ref.id;
        if (ref.start !== undefined) media.start = ref.start;
        if (ref.end !== undefined) media.end = ref.end;
      }
      const startRaw = val('ed-start');
      const endRaw = val('ed-end');
      if (startRaw !== '' && Number.isFinite(Number(startRaw))) media.start = Math.max(0, Math.floor(Number(startRaw)));
      if (endRaw !== '' && Number.isFinite(Number(endRaw))) media.end = Math.max(0, Math.floor(Number(endRaw)));
    }
    if (kind !== 'none') {
      const credit = val('ed-credit').trim();
      if (credit) media.credit = credit;
    }

    const options = [0, 1, 2, 3].map((i) => val(`ed-opt-${i}`));
    const checked = box.querySelector<HTMLInputElement>('input[name="ed-correct"]:checked');
    const correct = checked ? Number(checked.value) : 0;
    const timeRaw = val('ed-time');
    const time = Number(timeRaw);

    editing = {
      ...editing,
      prompt: val('ed-prompt'),
      media,
      options,
      correct: Number.isFinite(correct) ? correct : 0,
      timeLimit: Number.isFinite(time) && timeRaw !== '' ? time : 20,
      explanation: val('ed-explain'),
    };
  }

  function syncPreview(): void {
    if (!editing) return;
    const box = root.querySelector<HTMLElement>('#ed-preview');
    if (!box) return;
    const media = editing.media;
    if (media.kind === 'none') {
      box.innerHTML = `<p class="nyq-muted">Текстовый вопрос — медиа не нужно.</p>`;
      return;
    }
    if (media.kind === 'youtube' && !media.youtubeId) {
      box.innerHTML = `<p class="nyq-note nyq-note--warn">Не распознали ссылку. Вставьте ссылку вида <code>https://youtu.be/…</code> или id из 11 символов.</p>`;
      return;
    }
    if ((media.kind === 'image' || media.kind === 'audio') && !media.src) {
      box.innerHTML = `<p class="nyq-muted">Укажите путь к файлу, например <code>media/q01.jpg</code>.</p>`;
      return;
    }
    box.innerHTML = mediaHtml(media, { autoplay: false, compact: true });
  }

  function onEditorInput(event: Event): void {
    const id = (event.target as HTMLElement).id;
    if (id === 'ed-kind') return;
    readEditor();
    if (/^ed-(src|yt|start|end|credit)$/.test(id)) syncPreview();
  }

  function onEditorChange(event: Event): void {
    const target = event.target as HTMLElement;
    if (target.id === 'ed-kind') {
      readEditor();
      const host = root.querySelector<HTMLElement>('#ed-media-fields');
      if (host && editing) host.innerHTML = mediaFieldsHtml(editing.media);
    }
    syncPreview();
  }

  function cleanMedia(media: Media): Media {
    const clean: Media = { kind: media.kind };
    if (media.kind === 'image' || media.kind === 'audio') {
      if (media.src) clean.src = media.src.trim();
    }
    if (media.kind === 'youtube') {
      if (media.youtubeId) clean.youtubeId = media.youtubeId;
      if (typeof media.start === 'number' && media.start > 0) clean.start = Math.floor(media.start);
      if (typeof media.end === 'number' && media.end > 0) clean.end = Math.floor(media.end);
    }
    if (media.kind !== 'none' && media.credit) clean.credit = media.credit.trim();
    return clean;
  }

  function saveEditing(): void {
    if (!editing) return;
    readEditor();
    if (!editing) return;
    const draft = editing;
    const kept: number[] = [];
    draft.options.forEach((o, i) => {
      if (o.trim()) kept.push(i);
    });
    const options = kept.map((i) => draft.options[i].trim());
    const correct = kept.indexOf(draft.correct);
    const errors: string[] = [];
    if (options.length < 2) errors.push('Заполните минимум 2 варианта ответа');
    if (correct < 0) errors.push('Отметьте правильным вариант, в котором есть текст');
    const finalQuestion: Question = {
      ...draft,
      prompt: draft.prompt.trim(),
      options,
      correct: correct < 0 ? 0 : correct,
      explanation: (draft.explanation ?? '').trim(),
      media: cleanMedia(draft.media),
      enabled: draft.enabled !== false,
    };
    const check = validateQuestion(finalQuestion);
    errors.push(...check.errors);
    if (errors.length) {
      showToast('err', errors[0]);
      return;
    }
    if (editingIndex >= 0 && editingIndex < bank.questions.length) {
      bank.questions[editingIndex] = finalQuestion;
    } else {
      bank.questions.push(finalQuestion);
    }
    editing = null;
    editingIndex = -1;
    const saved = persist();
    view = 'list';
    render();
    showToast('ok', saved ? 'Вопрос сохранён в черновик' : 'Вопрос обновлён, но черновик не сохранился');
  }

  /* ---------- публикация ---------- */

  function readGh(): void {
    const val = (id: string): string => root.querySelector<HTMLInputElement>(`#${id}`)?.value ?? '';
    gh = {
      owner: val('gh-owner').trim(),
      repo: val('gh-repo').trim(),
      branch: val('gh-branch').trim() || 'main',
      path: val('gh-path').trim() || GH_DEFAULTS.path,
      token: val('gh-token').trim() || gh.token,
    };
    writeJson(KEYS.gh, gh);
  }

  function renderPublish(): void {
    view = 'publish';
    root.innerHTML = `<section class="nyq-admin nyq-admin--publish">
      ${topbar('Публикация банка вопросов', 'admin-cancel-edit')}
      <div class="nyq-card nyq-editor">
        <p class="nyq-admin__hint">Админка коммитит только <code>questions.json</code>. Картинки и аудио должны уже лежать в репозитории (папка <code>public/media</code>) — их загрузка из браузера не делается.</p>
        <div class="nyq-editor__row">
          <label class="nyq-field"><span class="nyq-field__label">Владелец репозитория</span>
            <input class="nyq-input" id="gh-owner" value="${esc(gh.owner)}" autocomplete="off"></label>
          <label class="nyq-field"><span class="nyq-field__label">Репозиторий</span>
            <input class="nyq-input" id="gh-repo" value="${esc(gh.repo)}" autocomplete="off"></label>
          <label class="nyq-field"><span class="nyq-field__label">Ветка</span>
            <input class="nyq-input" id="gh-branch" value="${esc(gh.branch)}" autocomplete="off"></label>
        </div>
        <label class="nyq-field"><span class="nyq-field__label">Путь к файлу в репозитории</span>
          <input class="nyq-input" id="gh-path" value="${esc(gh.path)}" autocomplete="off"></label>
        <label class="nyq-field"><span class="nyq-field__label">Fine-grained токен GitHub (право Contents: read and write)</span>
          <input class="nyq-input" id="gh-token" type="password" value="${esc(gh.token)}" placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
        <p class="nyq-admin__hint">Токен хранится в localStorage этого браузера и уходит только на <code>api.github.com</code>.
          Создать: <a class="nyq-link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Settings → Developer settings → Fine-grained tokens</a> → Repository access: only «${esc(gh.repo)}» → Permissions: Contents: Read and write.</p>
        <div class="nyq-publish__status nyq-publish__status--${publishStatus.kind}" id="gh-status">
          ${publishStatus.kind === 'busy' ? '<span class="nyq-spinner" aria-hidden="true"></span>' : ''}
          <span>${esc(publishStatus.text)}</span>
          ${publishStatus.url ? `<a class="nyq-link" href="${esc(publishStatus.url)}" target="_blank" rel="noopener">Открыть коммит ↗</a>` : ''}
        </div>
        <div class="nyq-editor__actions">
          <button class="nyq-btn nyq-btn--primary nyq-btn--xl" data-action="admin-publish" ${publishStatus.kind === 'busy' ? 'disabled' : ''}>Опубликовать в GitHub</button>
          <button class="nyq-btn nyq-btn--ghost nyq-btn--xl" data-action="admin-cancel-edit">← К списку</button>
        </div>
      </div>
    </section>`;
    const box = root.querySelector<HTMLElement>('.nyq-editor');
    box?.addEventListener('input', (event) => {
      const id = (event.target as HTMLElement).id;
      if (id.startsWith('gh-')) readGh();
    });
  }

  function toBase64(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function publish(): Promise<void> {
    readGh();
    const check = validateBank(bank);
    if (!check.ok) {
      publishStatus = { kind: 'err', text: `Сначала исправьте ошибки: ${check.errors[0]}` };
      renderPublish();
      return;
    }
    if (!gh.owner || !gh.repo || !gh.path) {
      publishStatus = { kind: 'err', text: 'Заполните владельца, репозиторий и путь к файлу' };
      renderPublish();
      return;
    }
    if (!gh.token) {
      publishStatus = { kind: 'err', text: 'Нужен fine-grained токен с правом Contents: read and write' };
      renderPublish();
      return;
    }

    publishStatus = { kind: 'busy', text: 'Отправляем на GitHub…' };
    renderPublish();

    const pathUrl = gh.path
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');
    const api = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/contents/${pathUrl}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${gh.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    try {
      let sha: string | undefined;
      const getRes = await fetch(`${api}?ref=${encodeURIComponent(gh.branch)}`, { headers });
      if (getRes.status === 200) {
        const data = (await getRes.json()) as { sha?: string };
        sha = data.sha;
      } else if (getRes.status !== 404) {
        throw new Error(`GitHub ответил ${getRes.status}${getRes.status === 401 ? ' — токен не подошёл' : getRes.status === 403 ? ' — нет прав на запись' : ''}`);
      }

      const payload = {
        meta: { title: bank.meta.title, version: (bank.meta.version || 1) + 1 },
        questions: bank.questions.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          media: cleanMedia(q.media),
          options: q.options,
          correct: q.correct,
          timeLimit: q.timeLimit,
          explanation: q.explanation ?? '',
          enabled: q.enabled !== false,
        })),
      };
      const json = `${JSON.stringify(payload, null, 2)}\n`;
      const body: Record<string, unknown> = {
        message: 'Обновить банк вопросов из админки',
        content: toBase64(json),
        branch: gh.branch,
      };
      if (sha) body.sha = sha;

      const putRes = await fetch(api, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!putRes.ok) {
        const detail = await putRes.text().catch(() => '');
        throw new Error(`GitHub ответил ${putRes.status}${putRes.status === 401 ? ' — токен не подошёл' : putRes.status === 403 ? ' — нет прав Contents: write' : ''}. ${detail.slice(0, 140)}`);
      }
      const result = (await putRes.json()) as { commit?: { sha?: string; html_url?: string } };
      const shortSha = result.commit?.sha?.slice(0, 7) ?? '';
      publishStatus = {
        kind: 'ok',
        text: `Готово: коммит ${shortSha}. Pages пересоберётся за минуту-две.`,
        url: result.commit?.html_url,
      };
      bank.meta.version = payload.meta.version;
      saveDraft(bank);
      source = 'draft';
    } catch (error) {
      publishStatus = { kind: 'err', text: error instanceof Error ? error.message : String(error) };
    }
    renderPublish();
  }

  /* ---------- события ---------- */

  const offClicks = onClickAction(root, async (action, el) => {
    const index = Number(el.dataset.index);
    switch (action) {
      case 'admin-new': {
        editing = emptyQuestion(nextQuestionId(bank.questions));
        editingIndex = -1;
        view = 'editor';
        render();
        break;
      }
      case 'admin-edit': {
        if (!Number.isInteger(index) || !bank.questions[index]) return;
        editing = { ...structuredClone(bank.questions[index]) };
        if (editing.media) editing.media = { ...editing.media };
        editingIndex = index;
        view = 'editor';
        render();
        break;
      }
      case 'admin-up': {
        moveQuestion(index, -1);
        break;
      }
      case 'admin-down': {
        moveQuestion(index, 1);
        break;
      }
      case 'admin-toggle': {
        const q = bank.questions[index];
        if (!q) return;
        q.enabled = q.enabled === false;
        persist();
        renderList();
        break;
      }
      case 'admin-duplicate': {
        const q = bank.questions[index];
        if (!q) return;
        const copy = structuredClone(q);
        copy.id = nextQuestionId(bank.questions);
        copy.prompt = `${q.prompt}`;
        bank.questions.splice(index + 1, 0, copy);
        persist();
        renderList();
        break;
      }
      case 'admin-delete': {
        const q = bank.questions[index];
        if (!q) return;
        if (!window.confirm(`Удалить вопрос «${q.prompt.slice(0, 40)}»?`)) return;
        bank.questions.splice(index, 1);
        persist();
        renderList();
        break;
      }
      case 'admin-export': {
        const data = `${JSON.stringify(bank, null, 2)}\n`;
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'new-year-questions.json';
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('ok', 'Файл скачан — его можно положить в public/questions/questions.json');
        break;
      }
      case 'admin-import': {
        root.querySelector<HTMLInputElement>('#admin-import-file')?.click();
        break;
      }
      case 'admin-publish-open': {
        publishStatus = { kind: 'idle', text: 'Заполните поля и нажмите «Опубликовать».' };
        view = 'publish';
        render();
        break;
      }
      case 'admin-publish': {
        await publish();
        break;
      }
      case 'admin-save-question': {
        saveEditing();
        break;
      }
      case 'admin-cancel-edit': {
        editing = null;
        editingIndex = -1;
        view = 'list';
        render();
        break;
      }
      case 'admin-reset': {
        if (!window.confirm('Сбросить черновик и вернуться к встроенному банку вопросов?')) return;
        clearDraft();
        const loaded = await loadBank('bundled');
        bank = loaded.bank;
        source = 'bundled';
        view = 'list';
        render();
        showToast('ok', 'Вернулись к встроенному банку');
        break;
      }
      default:
        break;
    }
  });

  async function init(): Promise<void> {
    view = 'loading';
    render();
    const loaded = await loadBank();
    bank = loaded.bank;
    source = loaded.source;
    view = 'list';
    render();
    if (loaded.errors.length) showToast('err', loaded.errors[0]);
    if (params.get('edit')) {
      // прямой заход в редактирование по индексу: #/admin?edit=3
      const idx = Number(params.get('edit')) - 1;
      if (Number.isInteger(idx) && bank.questions[idx]) {
        editing = { ...structuredClone(bank.questions[idx]) };
        editingIndex = idx;
        view = 'editor';
        render();
      }
    }
  }

  void init();

  return () => {
    closed = true;
    offClicks();
  };
}
