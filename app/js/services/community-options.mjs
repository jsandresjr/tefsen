import { escapeHTML } from '../utils.js';

export const topics = Object.freeze({ gaming: 'Gaming', music: 'Music', football: 'Football', tech: 'Tech',
  food: 'Food', movies: 'Movies', 'local-life': 'Local life' });

export const replyAudiences = Object.freeze({ everyone: 'Everyone', following: 'People I follow', closed: 'Replies closed' });

export const ownOption = (source, key) => typeof key === 'string' && Object.hasOwn(source, key);

const address = /(?<![\p{L}\p{N}_@.\/-])(?:[a-z][a-z\d+.-]*:\/\/[^\s<>"']*|(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:[\p{L}]{2,63}|xn--[a-z\d-]+)(?![\p{L}\p{N}_-])(?:[/:?#][^\s<>"']*)?)/giu;

export function hasOutsideLink(text) {
  return [...text.normalize('NFKC').matchAll(address)].some(([match]) => {
    const candidate = match.replace(/[.,!?;:)\]}]+$/, '');
    try {
      const url = new URL(candidate.includes('://') ? candidate : `https://${candidate}`);
      return url.protocol !== 'https:' || Boolean(url.port || url.username || url.password) ||
        !['tefsen.com', 'www.tefsen.com'].includes(url.hostname);
    } catch {
      return true;
    }
  });
}

export function formatCommunityText(text = '') {
  const inline = line => line.split(/(\*\*[^*\n]+\*\*)/).map((part, index) =>
    index % 2 ? `<strong>${escapeHTML(part.slice(2, -2))}</strong>` : escapeHTML(part)).join('');
  return text.split('\n').map(line => {
    if (line.startsWith('> ')) return `<em>“${inline(line.slice(2))}”</em>`;
    if (/^[-*] /.test(line)) return `• ${inline(line.slice(2))}`;
    return inline(line);
  }).join('<br>');
}
