import { escapeHTML, icon, initials, relativeTime } from './utils.js';
import { mergePublicFeedPage, validPublicEntryId } from './services/public-feed-model.mjs';
import { readPublicFeed } from './services/public-feed-service.js';
import { brandMark, signalArtwork } from './signal-design.js';

export function feedIntroMarkup(compact = false) {
  return `<section class="signal-panel feed-intro${compact ? ' feed-intro-compact' : ''}">
    ${signalArtwork(!compact)}
    <p>Open to everyone</p><h1>Written${compact ? ' ' : '<br>'}in public.</h1>
  </section>`;
}

function entryMarkup(entry, { link = false, reply = false } = {}) {
  const { id, authorName, authorUsername, title, body, createdAtMillis } = entry;
  const date = new Date(createdAtMillis);
  const showTitle = !reply && title.trim() && title !== body.trim().slice(0, 100).trim();
  return `<article class="public-entry${link ? ' public-timeline-entry' : ''}${reply ? ' public-reply' : ''}">
    ${link ? `<span class="public-avatar" aria-hidden="true">${escapeHTML(initials(authorName))}</span>` : ''}
    <div class="public-entry-copy">
    <header>
      ${!link ? `<span class="public-avatar" aria-hidden="true">${escapeHTML(initials(authorName))}</span>` : ''}
      <div class="public-entry-author"><strong>${escapeHTML(authorName)}</strong>
        <div>${authorUsername ? `<span>@${escapeHTML(authorUsername.replace(/^@+/, ''))}</span>` : ''}
          <time datetime="${date.toISOString()}">${escapeHTML(relativeTime(date))}</time></div>
      </div>
    </header>
    ${showTitle ? `<h3>${escapeHTML(title)}</h3>` : ''}
    <p class="${link ? 'public-entry-excerpt' : ''}">${escapeHTML(body)}</p>
    ${link ? `<a class="public-open-thread" href="#/post/${id}" aria-label="Read conversation by ${escapeHTML(authorName)}">Read conversation ${icon('arrow-right', 16)}</a>` : ''}
    </div>
  </article>`;
}

export function createPublicFeedView(root) {
  let view = null;
  let homePage = null;
  let homeScroll = 0;

  function leave({ reset = false } = {}) {
    if (view?.postId === null) homeScroll = window.scrollY;
    view = null;
    if (reset) {
      homePage = null;
      homeScroll = 0;
    }
  }

  function show(postId = null) {
    if (view?.postId === postId) return;
    leave();
    const isThread = postId !== null;
    const returnPath = isThread && validPublicEntryId(postId) ? `/post/${postId}` : '';
    const current = { postId, page: isThread ? null : homePage, busy: false, failure: '', retry: null };
    view = current;
    root.innerHTML = `
      <div class="public-feed">
        <header class="public-topbar"><div class="public-topbar-inner">
          ${isThread
            ? `<a class="public-icon" href="#/home" aria-label="Back to feed">${icon('arrow-left', 22)}</a><h1>Thread</h1>`
            : `<a class="public-brand" href="#/home">${brandMark()}<strong>Tefsen</strong></a>`}
          <button class="public-icon public-appearance" type="button" data-open-appearance aria-label="Appearance">${icon('palette', 22)}</button>
          <a class="public-sign-in" href="#/sign-in${returnPath}">Sign in</a>
        </div></header>
        <main id="app-main" class="public-feed-main" tabindex="-1">
          ${isThread ? '<div data-guest-post></div>' : feedIntroMarkup()}
          <div class="public-feed-heading"><h2>${isThread ? 'Public replies' : 'Latest posts'}</h2>
            <button class="public-icon" data-guest-refresh type="button" aria-label="${isThread ? 'Refresh replies' : 'Refresh feed'}">${icon('refresh', 22)}</button>
          </div>
          <div data-guest-entries></div>
          <p class="public-feed-status" data-guest-status role="status"></p>
          <button class="public-more" data-guest-more type="button" hidden></button>
          <aside class="public-join"><a class="signal-primary" href="#/join${returnPath}">${isThread ? 'Create an account to reply' : 'Join the conversation'} ${icon('arrow-right', 20)}</a></aside>
        </main>
      </div>`;
    const select = name => root.querySelector(`[data-guest-${name}]`);
    Object.assign(current, {
      post: select('post'), entries: select('entries'), status: select('status'),
      refresh: select('refresh'), more: select('more')
    });
    current.refresh.addEventListener('click', () => load(current));
    current.more.addEventListener('click', () => load(current, current.failure ? current.retry : current.page?.next));
    updateContent(current);
    updateStatus(current);
    requestAnimationFrame(() => {
      if (view === current) window.scrollTo(0, isThread ? 0 : homeScroll);
    });
    if (!current.page) void load(current);
  }

  function updateContent(current) {
    const { page, postId } = current;
    if (current.post) current.post.innerHTML = page?.post ? `<div class="signal-panel public-conversation">
      <div class="public-conversation-label">${signalArtwork()}${icon('globe', 15)} Public post</div>${entryMarkup(page.post)}</div>` : '';
    current.entries.innerHTML = (page?.entries || []).map(entry =>
      entryMarkup(entry, { link: postId === null, reply: postId !== null })).join('');
  }

  function updateStatus(current) {
    const { page, busy, failure, postId } = current;
    const isThread = postId !== null;
    current.status.textContent = failure || (busy
      ? (isThread ? 'Loading conversation…' : 'Loading public posts…')
      : page && !page.entries.length && !page.next
        ? (isThread ? 'No public replies yet.' : 'No public posts yet.')
        : '');
    current.status.hidden = !current.status.textContent;
    current.refresh.setAttribute('aria-disabled', String(busy));
    current.more.hidden = current.unavailable || !(failure || page?.next || (busy && !current.more.hidden));
    current.more.textContent = failure ? 'Try again' : 'Load more';
    current.more.setAttribute('aria-disabled', String(busy));
  }

  async function load(current, cursor = null) {
    if (view !== current || current.busy) return;
    if (current.postId !== null && !validPublicEntryId(current.postId)) {
      current.failure = 'Post unavailable.';
      current.unavailable = true;
      updateStatus(current);
      return;
    }
    current.busy = true;
    current.failure = '';
    current.retry = cursor;
    updateStatus(current);
    try {
      const next = await readPublicFeed(current.postId, cursor);
      if (view !== current) return;
      current.page = mergePublicFeedPage(cursor ? current.page : null, next);
      current.unavailable = false;
      if (current.postId === null) homePage = current.page;
      updateContent(current);
    } catch (error) {
      if (view !== current) return;
      if (error.code === 'functions/not-found' && current.postId !== null) {
        current.page = null;
        current.unavailable = true;
        current.failure = 'Post unavailable. It may have been removed or made private.';
        updateContent(current);
      } else {
        current.failure = navigator.onLine === false ? 'You’re offline. Reconnect and try again.'
          : error.code === 'public-feed/app-check' ? 'Public browsing is temporarily unavailable on the web. Sign in to continue.'
          : current.postId === null ? 'Couldn’t load the public feed. Try again or sign in.'
            : 'Couldn’t load the conversation. Try again or sign in.';
      }
    } finally {
      current.busy = false;
      if (view === current) updateStatus(current);
    }
  }

  return { show, leave };
}
