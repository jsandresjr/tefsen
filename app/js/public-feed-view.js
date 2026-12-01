import { escapeHTML, icon } from './utils.js';
import { languagePickerMarkup, uiText, uiMarkup } from './interface-language.mjs?v=92';
import { mergePublicFeedPage, validPublicEntryId } from './services/public-feed-model.mjs?v=88';
import { readPublicFeed } from './services/public-feed-service.js?v=88';
import { communityPostTitle } from './services/text-first-workflow.mjs?v=87';
import { brandMark, signalArtwork } from './signal-design.js';
import { topics, formatCommunityText } from './services/community-options.mjs?v=87';

export function feedIntroMarkup(compact = false) {
  const heading = compact ? 'h2' : 'h1';
  return `<section class="signal-panel feed-intro${compact ? ' feed-intro-compact' : ''}">
    ${signalArtwork(!compact)}
    <p>${uiMarkup("Open to everyone")}</p><${heading}>${uiMarkup("Written in public.")}</${heading}>
  </section>`;
}

function entryMarkup(entry, { link = false, reply = false } = {}) {
  const { id, authorName, authorUsername, title, body, createdAtMillis } = entry;
  const date = new Date(createdAtMillis);
  const heading = communityPostTitle(title, body);
  const text = heading ? `${heading}\n\n${body}` : body;
  const initial = [...authorName.trim()][0]?.toUpperCase() || '';
  const avatar = `<span class="public-avatar" aria-hidden="true">${escapeHTML(initial)}</span>`;
  return `<article class="public-entry${link ? ' public-timeline-entry' : ''}${reply ? ' public-reply' : ''}"${reply ? ` id="reply-${id}" tabindex="-1"` : ''}>
    ${link ? avatar : ''}
    <div class="public-entry-copy">
    <header>
      ${link ? '' : avatar}
      <div class="public-entry-author"><strong>${escapeHTML(authorName)}</strong>
        <div>${authorUsername ? `<span>@${escapeHTML(authorUsername.replace(/^@+/, ''))} · </span>` : ''}<time datetime="${date.toISOString()}">${escapeHTML(date.toLocaleDateString(document.documentElement.lang || 'en', { dateStyle: 'medium' }))}</time></div>
      </div>
    </header>
    ${entry.ama ? `<small>${uiMarkup("Ask me anything")}</small>` : ''}
    ${entry.seriesTitle ? `<small>${uiMarkup("Series · {0}", entry.seriesTitle)}</small>` : ''}
    ${entry.hasQuote && link ? `<small>Quotes a Tefsen post</small>` : ''}
    ${entry.spoiler ? link ? `<p>${escapeHTML(entry.spoiler)} · Open to reveal</p>` : `<details><summary>${escapeHTML(entry.spoiler)} · Show post</summary><p>${formatCommunityText(text)}</p></details>` : `<p class="${link ? 'public-entry-excerpt' : ''}">${formatCommunityText(text)}</p>`}
    ${entry.topic ? `<a class="social-secondary" href="#/topic/${entry.topic}">${topics[entry.topic]}</a>` : ''}
    ${link ? `<a class="public-open-thread" href="#/post/${id}" aria-label="${uiMarkup('Read conversation by {0}', authorName)}">${uiMarkup('Read conversation')} ${icon('arrow-right', 16)}</a>` : ''}
    </div>
  </article>`;
}

export function seriesNavigationMarkup(context) {
  const links = [
    [context?.previousInSeries, 'Previous in series'],
    [context?.nextInSeries, 'Next in series']
  ].filter(([row]) => validPublicEntryId(row?.postId)).map(([row, label]) =>
    `<a class="social-secondary" href="#/post/${encodeURIComponent(row.postId)}">${uiMarkup(label)}</a>`).join('');
  return links ? `<nav class="social-thread-tools" aria-label="Post series">${links}</nav>` : '';
}

function guestContextMarkup(page) {
  const { quote, link, series = [] } = page.context || {};
  const card = (row, label) => /^[\w-]{1,128}$/.test(row?.postId || '')
    ? `<article class="public-entry"><div><strong>${escapeHTML(label)}</strong><p>${escapeHTML(row.text)}</p><a href="#/post/${row.postId}">${uiMarkup("Open conversation")}</a></div></article>` : '';
  const otherPosts = series.filter(row => row.postId !== page.post.id);
  return (quote ? card(quote, uiText("Quoted post · {0}", quote.authorName)) : page.context && page.post.hasQuote ? `<p>${uiMarkup("Quoted post unavailable.")}</p>` : '') +
    (link && link.postId !== quote?.postId ? card(link, uiText("Tefsen link · {0}", link.authorName)) : '') +
    seriesNavigationMarkup(page.context) +
    (otherPosts.length ? `<details><summary>${uiMarkup("More from this series")}</summary>${otherPosts.map(row => card(row, row.authorName)).join('')}</details>` : '');
}

export function createPublicFeedView(root) {
  let view = null;
  let homePage = null;
  let homeScroll = 0;

  function leave({ reset = false } = {}) {
    if (view?.postId === null) homeScroll = view.main.scrollTop;
    view = null;
    if (reset) {
      homePage = null;
      homeScroll = 0;
    }
  }

  function show(postId = null, replyId = null) {
    if (view?.postId === postId && view.replyId === replyId) return;
    leave();
    const isThread = postId !== null;
    const returnPath = isThread && validPublicEntryId(postId) ? `/post/${postId}${replyId ? `/${replyId}` : ''}` : '';
    const current = { postId, replyId, focusedReply: false, page: isThread ? null : homePage, busy: false, failure: '', retry: null };
    view = current;
    root.innerHTML = `
      <div class="public-feed">
        <header class="public-topbar"><div class="public-topbar-inner">
          ${isThread
            ? `<a class="public-icon" href="#/home" aria-label="${uiMarkup("Back to feed")}">${icon('arrow-left', 22)}</a><h1>${uiMarkup("Thread")}</h1>`
            : `<a class="public-brand" href="#/home">${brandMark()}<strong>Tefsen</strong></a>`}
          ${isThread ? `<button class="public-icon public-jump" data-guest-jump type="button" aria-label="${uiMarkup("Jump to replies")}" hidden>${icon('comment', 21)}</button>` : ''}
          <button class="public-icon public-appearance" type="button" data-open-appearance aria-label="${uiMarkup("Appearance")}">${icon('palette', 22)}</button>
          <a class="public-sign-in" href="#/sign-in${returnPath}">${uiMarkup("Sign in")}</a>
        </div></header>
        <main id="app-main" class="public-feed-main" data-guest-main tabindex="-1">
          ${isThread ? '' : languagePickerMarkup()}
          ${isThread ? '<div data-guest-post></div>' : feedIntroMarkup() + `<details class="social-feature-panel"><summary>${uiMarkup("Topics")}</summary><div class="social-thread-tools">${Object.entries(topics).map(([id,label]) => `<a href="#/topic/${id}">${uiMarkup(label)}</a>`).join('')}</div></details>`}
          <div class="public-feed-heading" data-guest-heading ${isThread ? 'hidden' : ''}><h2 tabindex="-1">${isThread ? uiMarkup("Public replies") : uiMarkup("Latest posts")}</h2>
            ${isThread ? '<span class="public-reply-count" data-guest-count hidden></span>' : ''}
            <button class="public-icon" data-guest-refresh type="button" aria-label="${isThread ? uiMarkup("Refresh replies") : uiMarkup("Refresh feed")}">${icon('refresh', 22)}</button>
          </div>
          <div data-guest-entries></div>
          <p class="public-feed-status" data-guest-status role="status"></p>
          <button class="public-more" data-guest-more type="button" hidden></button>
        </main>
        ${isThread ? '' : `<button class="public-back-top public-icon" data-guest-top type="button" aria-label="${uiMarkup("Back to top")}" hidden>${icon('arrow-right', 20)}</button>`}
        <footer class="public-join"><a class="signal-primary" href="#/join${returnPath}">${isThread ? uiMarkup("Create an account to reply") : uiMarkup("Join the conversation")} ${icon('arrow-right', 20)}</a></footer>
      </div>`;
    const select = name => root.querySelector(`[data-guest-${name}]`);
    Object.assign(current, {
      post: select('post'), entries: select('entries'), status: select('status'), main: select('main'),
      refresh: select('refresh'), more: select('more'), heading: select('heading'),
      jump: select('jump'), count: select('count')
    });
    current.refresh.addEventListener('click', () => load(current));
    current.more.addEventListener('click', () => load(current, current.failure ? current.retry : current.page?.next));
    current.jump?.addEventListener('click', () => {
      const heading = current.heading.querySelector('h2');
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    });
    const top = select('top');
    if (top) {
      current.main.addEventListener('scroll', () => { top.hidden = current.main.scrollTop < current.main.clientHeight; }, { passive: true });
      top.addEventListener('click', () => {
        current.main.focus({ preventScroll: true });
        current.main.scrollTop = 0;
      });
    }
    updateContent(current);
    updateStatus(current);
    requestAnimationFrame(() => {
      if (view === current && !isThread) current.main.scrollTop = homeScroll;
    });
    if (!current.page) void load(current);
  }

  function updateContent(current) {
    const { page, postId } = current;
    if (current.post) {
      current.post.innerHTML = page?.post ? `<div class="signal-panel public-conversation">
        <div class="signal-panel public-conversation-label">${signalArtwork()}${icon('globe', 16)} ${uiMarkup("Public post")}</div>${entryMarkup(page.post)}${guestContextMarkup(page)}</div>` : '';
      current.heading.hidden = current.jump.hidden = !page?.post;
      current.count.hidden = !page?.post || Boolean(page.next);
      current.count.textContent = current.count.hidden ? '' : String(page.entries.length);
    }
    const target = page?.targetReply;
    const entries = (page?.entries || []).filter(entry => entry.id !== current.replyId || target);
    const visible = target && !entries.some(entry => entry.id === target.id) ? [target, ...entries] : entries;
    current.entries.innerHTML = visible.map(entry =>
      entryMarkup(entry, { link: postId === null, reply: postId !== null })).join('');
    if (current.replyId && !current.focusedReply) {
      const reply = document.getElementById(`reply-${current.replyId}`);
      if (reply) {
        current.focusedReply = true;
        requestAnimationFrame(() => {
          if (view !== current || !reply.isConnected) return;
          reply.focus({ preventScroll: true });
          reply.scrollIntoView({ block: 'center' });
        });
      }
    }
  }

  function updateStatus(current) {
    const { page, busy, failure, postId } = current;
    const isThread = postId !== null;
    current.status.textContent = uiText(failure || (busy && !page
      ? (isThread ? 'Loading conversation…' : 'Loading public posts…')
      : current.replyId && page?.post && !page.targetReply
        ? 'This reply is unavailable. You can still read the conversation.'
      : page && !page.entries.length && !page.next
        ? (isThread ? 'No public replies yet.' : 'No public posts yet.')
        : ''));
    current.status.hidden = !current.status.textContent;
    current.refresh.setAttribute('aria-disabled', String(busy));
    current.more.hidden = current.unavailable || !(failure || page?.next || (busy && !current.more.hidden));
    current.more.textContent = failure ? uiText("Try again") : uiText("Load more");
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
      const next = await readPublicFeed(current.postId, cursor, current.replyId);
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
