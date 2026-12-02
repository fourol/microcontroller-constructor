(() => {
  const root = document.documentElement;
  try { root.dataset.theme = localStorage.getItem('editor-theme') === 'dark' ? 'dark' : 'light'; }
  catch { root.dataset.theme = 'light'; }
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('themeToggle');
    const sync = () => {
      const dark = root.dataset.theme === 'dark';
      button.setAttribute('aria-pressed', String(dark));
      button.textContent = dark ? '☀ Светлая тема' : '☾ Тёмная тема';
      button.title = dark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему';
    };
    sync();
    button.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('editor-theme', root.dataset.theme); } catch {}
      sync();
    });
  });
})();
