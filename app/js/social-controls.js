import { escapeHTML } from './utils.js';
import { socialAction } from './services/community-write-service.js?v=88';
import { UNFILED_SAVED_FOLDER } from './services/text-first-workflow.mjs?v=87';

export function storedPollDraft(storage, uid, draft) {
  const key = `tefsen-poll-draft:${uid}`;
  try {
    if (draft === null) storage.removeItem(key);
    else if (draft !== undefined) storage.setItem(key, JSON.stringify(draft));
    else return JSON.parse(storage.getItem(key) || 'null');
  } catch { /* A blocked browser store leaves the current form usable. */ }
  return null;
}

export function readPollEditor(form) {
  if (!form.elements.namedItem('addPoll')?.checked) return null;
  return {
    options: [...form.querySelectorAll('[data-poll-option]')].map(field => field.value),
    durationHours: Number(form.elements.namedItem('pollDuration').value)
  };
}

export function readPollDraft(form) {
  const editor = readPollEditor(form);
  return editor ? { ...editor, options: editor.options.map(option => option.trim()).filter(Boolean) } : null;
}

export function validatePollDraft(poll) {
  if (!poll) return '';
  if (poll.options.length < 2 || poll.options.length > 4 || poll.options.some(option => option.length > 60) ||
      new Set(poll.options.map(option => option.toLowerCase())).size !== poll.options.length) {
    return 'Enter two to four different poll choices.';
  }
  return '';
}

export function pollEditorMarkup(draft) {
  const durations = [[1, '1 hour'], [24, '1 day'], [72, '3 days'], [168, '7 days']];
  return `<div class="social-poll-editor" data-poll-editor>
    <label><input type="checkbox" name="addPoll" data-poll-draft ${draft ? 'checked' : ''}> Add a poll</label>
    <fieldset data-poll-fields ${draft ? '' : 'hidden'}><legend>Poll choices</legend>
      ${[0, 1, 2, 3].map(index => `<label>Choice ${index + 1}${index >= 2 ? ' (optional)' : ''}
        <input class="input" data-poll-option maxlength="60" value="${escapeHTML(draft?.options?.[index] || '')}"></label>`).join('')}
      <label>Closes after <select class="select" name="pollDuration" data-poll-draft>
        ${durations.map(([value, label]) => `<option value="${value}" ${(draft?.durationHours || 24) === value ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label>
    </fieldset></div>`;
}

export function pollMarkup(poll, now = Date.now()) {
  if (!Array.isArray(poll?.options) || !Array.isArray(poll?.counts)) return '';
  const total = poll.counts.reduce((sum, count) => sum + Number(count), 0);
  const closed = poll.closed || now >= poll.closesAtMillis;
  const reveal = closed || Number.isInteger(poll.selected);
  return `<section class="social-feature-panel" aria-label="Poll"><h2 tabindex="-1">Poll</h2>
    ${poll.options.map((option, index) => {
      if (!reveal) return `<button class="social-secondary" type="button" data-poll-vote="${index}">${escapeHTML(option)}</button>`;
      const percent = total ? Math.round(poll.counts[index] * 100 / total) : 0;
      return `<div><span>${poll.selected === index ? 'Your vote · ' : ''}${escapeHTML(option)} · ${percent}% · ${voteCount(poll.counts[index])}</span>
        <progress max="100" value="${percent}" aria-label="${escapeHTML(option)}"></progress></div>`;
    }).join('')}
    <small>${closed ? `Poll closed · ${voteCount(total)}` : 'Closes ' + escapeHTML(new Date(poll.closesAtMillis).toLocaleString()) + (reveal ? ` · ${voteCount(total)}` : '')}</small>
    ${reveal ? '<button type="button" class="social-secondary" data-thread-action="refresh-poll">Refresh results</button>' : ''}
  </section>`;
}

function voteCount(count) {
  return count === 1 ? '1 vote' : `${count} votes`;
}

export function foldersMarkup(folders, selected) {
  return `<div class="social-folder-controls">
    <label>Folder <select class="select" data-saved-folder><option value="">All saved posts</option>
      <option value="${UNFILED_SAVED_FOLDER}" ${selected === UNFILED_SAVED_FOLDER ? 'selected' : ''}>Unfiled</option>
      ${folders.map(folder => `<option value="${escapeHTML(folder.id)}" ${folder.id === selected ? 'selected' : ''}>${escapeHTML(folder.name)}</option>`).join('')}</select></label>
    <button class="social-secondary" type="button" data-folder-manage="folderCreate">New folder</button>
    <div data-folder-actions ${folders.some(folder => folder.id === selected) ? '' : 'hidden'}>
      <button class="social-secondary" type="button" data-share-collection>Share collection</button>
      <button class="social-secondary" type="button" data-folder-manage="folderRename">Rename folder</button>
      <button class="social-secondary" type="button" data-folder-manage="folderDelete">Delete folder</button>
    </div>
  </div>`;
}

export function folderPickerMarkup(post, folders) {
  if (!folders.length) return '';
  return `<label class="social-folder-picker">Move to folder <select class="select" data-post-folder="${escapeHTML(post.id)}">
    <option value="">Unfiled</option>
    ${folders.map(folder => `<option value="${escapeHTML(folder.id)}" ${folder.id === post._folderId ? 'selected' : ''}>${escapeHTML(folder.name)}</option>`).join('')}
  </select></label>`;
}

const pendingMentions = new WeakMap();

function mentionAtCursor(field) {
  const end = field.selectionStart;
  const match = /(?<![\w@.%+\-])@([a-z0-9_]{1,24})$/i.exec(field.value.slice(0, end));
  return match ? { start: match.index, end, prefix: match[1] } : null;
}

export function queueMentionSuggestions(field, uid) {
  const results = field.form?.querySelector('[data-mention-results]');
  if (!results) return;
  clearTimeout(pendingMentions.get(field));
  results.replaceChildren();
  const mention = mentionAtCursor(field);
  if (!uid || !mention) return;
  pendingMentions.set(field, setTimeout(async () => {
    try {
      const response = await socialAction(uid, 'mentionSearch', { prefix: mention.prefix });
      const current = mentionAtCursor(field);
      if (!field.isConnected || !current || current.start !== mention.start || current.prefix !== mention.prefix) return;
      results.innerHTML = (response?.people || []).map(person =>
        `<button class="social-secondary" type="button" data-select-mention="${escapeHTML(person.username)}">${escapeHTML(person.name)} · @${escapeHTML(person.username)}</button>`
      ).join('');
    } catch { /* Typing @handle remains available without suggestions. */ }
  }, 240));
}

export function insertMention(button) {
  const field = button.form?.elements.namedItem('content');
  const mention = field && mentionAtCursor(field);
  if (!mention) return;
  const replacement = `@${button.dataset.selectMention} `;
  if (field.value.length - (mention.end - mention.start) + replacement.length > field.maxLength) return;
  field.setRangeText(replacement, mention.start, mention.end, 'end');
  field.focus();
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
