import {offlineOwnerKey, offlinePosts, removeOfflinePost} from './services/community-enhancements.mjs';
import {setInterfaceLanguage, uiText} from './interface-language.mjs?v=92';

const root = document.getElementById('offline-posts');
const status = document.getElementById('offline-status');

function render() {
  root.replaceChildren();
  let owner;
  try { owner = localStorage.getItem(offlineOwnerKey); }
  catch { status.textContent = 'Offline storage is unavailable in this browser.'; return; }
  const posts = offlinePosts(localStorage, owner);
  status.textContent = posts.length ? '' : uiText('No downloaded posts are available.');
  for (const post of posts) {
    const article = document.createElement('article');
    const name = document.createElement('strong');
    name.textContent = post.author;
    const body = document.createElement('p');
    body.textContent = post.body;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = uiText('Remove download');
    remove.addEventListener('click', () => {
      try { removeOfflinePost(localStorage, owner, post.id); render(); }
      catch { status.textContent = 'The download couldn’t be removed.'; }
    });
    article.append(name, body, remove);
    root.append(article);
  }
}

render();
void setInterfaceLanguage().then(() => {
  document.title = uiText('Offline reading') + ' · Tefsen';
  document.querySelectorAll('[data-offline-text]').forEach(node => { node.textContent = uiText(node.textContent); });
  render();
}).catch(() => {});
window.addEventListener('storage', render);
