export const writingPages = new Map([
  ['drafts', 'Drafts'],
  ['scheduled', 'Scheduled'],
  ['archive', 'Archives']
]);

export function writingHeading(selected, label) {
  const links = Array.from(writingPages, ([page, name]) =>
    `<a href="#/library/${page}" class="social-secondary"${page === selected ? ' aria-current="page"' : ''}>${label(name)}</a>`);
  return `<div class="social-section-heading"><h1>${label('My Writing')}</h1><a class="social-secondary" href="#/settings">${label('Settings')}</a></div>
    <nav class="social-thread-tools writing-tabs" aria-label="${label('My Writing')}">${links.join('')}</nav>`;
}

// A poll, quote or schedule may be in progress before its author writes a title.
export function hasWritingDraft({text, poll, options = {}}) {
  if (text?.trim() || poll) return true;
  return Object.entries(options || {}).some(([key, value]) =>
    key === 'replyAudience' ? Boolean(value && value !== 'everyone') : Boolean(value));
}
