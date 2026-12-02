import {escapeHTML} from './utils.js';
import {uiMarkup} from './interface-language.mjs?v=92';

export function mountSharedFolders(panel, call, savedPosts) {
  let selected = null;
  let busy = false;
  const esc = escapeHTML;
  const label = uiMarkup;
  const button = (caption, action, id = '') => `<button type="button" class="social-secondary" data-shared-action="${action}" data-id="${esc(id)}">${label(caption)}</button>`;
  const form = (action, field, caption) => `<form class="form-grid" data-shared-form="${action}">${field}<button class="social-secondary" type="submit">${label(caption)}</button></form>`;
  const errors = panel.querySelector('[data-shared-status]');
  const content = panel.querySelector('[data-shared-content]');
  const show = html => { if (panel.isConnected) content.innerHTML = html; };

  async function load() {
    if (!selected) {
      const {folders = []} = await call('sharedFolderList');
      show(`<p class="social-subtle">${label("Invite people to collect public posts together. Private notes stay in your own Saved posts.")}</p>
        <div class="shared-folder-rows">${folders.map(row =>
          `<div><strong>${esc(row.name)}</strong><span>${row.pending ? button('Accept', 'join', row.id) + button('Decline', 'leave', row.id) : button('Open', 'open', row.id)}</span></div>`).join('')}</div>
        ${form('create', `<label>${label("Folder name")} <input class="input" name="value" maxlength="40" required></label>`, 'Create shared folder')}`);
      return;
    }
    const folder = await call('sharedFolderRead', {folderId:selected});
    const managementOpen = content.querySelector('[data-shared-members]')?.open;
    const alreadyAdded = new Set(folder.posts.map(post => post.postId));
    const choices = savedPosts().filter(post => post.guestPublic && post.visibility === 'public' && !alreadyAdded.has(post.id));
    show(`<div class="shared-folder-rows">
        <div><h3>${esc(folder.name)}</h3>${button('Back', 'back')}</div>
        ${folder.posts.map(post => `<div><a href="#/post/${encodeURIComponent(post.postId)}" data-shared-post-link><strong>${esc(post.authorName)}</strong><small>${esc(post.text)}</small></a>
          ${button('Remove', 'remove-post', post.postId)}</div>`).join('')}
      </div>
      ${choices.length ? form('add-post', `<label>${label("Add from Saved posts")} <select class="select" name="value" required>${choices.map(post =>
        `<option value="${esc(post.id)}">${esc((post.content || post.title || post.authorName || 'Tefsen post').slice(0,90))}</option>`).join('')}</select></label>`, 'Add post') :
        `<p class="social-subtle">${label("Save a public post to add it here.")}</p>`}
      ${folder.owner ? `<details class="social-feature-panel" data-shared-members ${managementOpen ? 'open' : ''}><summary>${label("Manage members")}</summary>
        ${form('invite', `<label>${label("Tefsen username")} <input class="input" name="value" maxlength="25" required></label>`, 'Invite')}
        <div class="shared-folder-rows">${(folder.members || []).map(member =>
          `<div><span>${esc(member.name)} ${member.pending ? label("Invitation pending") : ''}</span>${button('Remove', 'remove-member', member.id)}</div>`).join('')}</div>
        ${button('Delete shared folder', 'delete')}</details>` : button('Leave folder', 'leave', selected)}`);
  }

  async function run(work) {
    if (busy || !panel.isConnected) return;
    busy = true;
    const controls = [...content.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')];
    controls.forEach(control => { control.disabled = true; });
    content.setAttribute('aria-busy', 'true');
    errors.textContent = '';
    try { await work(); await load(); }
    catch (error) {
      const message = error?.message;
      errors.textContent = message && message !== 'INTERNAL' ? message : 'Couldn’t update this folder. Try again.';
      if (!content.childElementCount) show(button('Retry', 'retry'));
    } finally {
      controls.forEach(control => { control.disabled = false; });
      content.removeAttribute('aria-busy');
      busy = false;
    }
  }

  panel.addEventListener('click', event => {
    if (event.target.closest('[data-shared-post-link]')) {
      panel.closest('.modal-backdrop')?.remove();
      return;
    }
    const control = event.target.closest('[data-shared-action]');
    if (!control) return;
    const {sharedAction:action, id} = control.dataset;
    void run(async () => {
      if (action === 'open') selected = id;
      if (action === 'back') selected = null;
      if (action === 'join' || action === 'leave') {
        const {joined} = await call('sharedFolderRespond', {folderId:id, enabled:action === 'join'});
        selected = joined ? id : null;
      }
      if (action === 'remove-post') await call('sharedFolderPost', {folderId:selected, postId:id, enabled:false});
      if (action === 'remove-member') await call('sharedFolderRemoveMember', {folderId:selected, targetUid:id});
      if (action === 'delete' && window.confirm('Delete this shared folder for everyone?')) {
        await call('sharedFolderDelete', {folderId:selected});
        selected = null;
      }
    });
  });
  panel.addEventListener('submit', event => {
    const form = event.target;
    const action = form.dataset.sharedForm;
    if (!action) return;
    event.preventDefault();
    const value = new FormData(form).get('value');
    void run(async () => {
      if (action === 'create') selected = (await call('sharedFolderCreate', {name:value})).id;
      if (action === 'invite') await call('sharedFolderInvite', {folderId:selected, username:value});
      if (action === 'add-post') await call('sharedFolderPost', {folderId:selected, postId:value, enabled:true});
    });
  });
  void run(async () => {});
}
