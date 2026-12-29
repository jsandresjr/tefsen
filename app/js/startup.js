// Independent of the application module graph, so a failed import still has a way back.
(() => {
  const page = document.documentElement;
  function check() {
    const root = document.getElementById('app-root');
    if (!root || !root.childElementCount || root.querySelector('.signal-launch')) {
      page.dataset.slowStart = 'true';
    }
  }
  setTimeout(check, 10000);
  window.addEventListener('error', event => {
    if (event.target?.matches?.('script[type="module"][src^="js/app.js"]')) check();
  }, true);
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-reload-app]')) return;
    event.preventDefault();
    location.reload();
  });
})();
