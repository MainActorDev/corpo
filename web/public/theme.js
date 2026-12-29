// Loaded before the page is drawn, so that it never shows in the wrong theme first. Dark is the start.
try {
  if (localStorage.getItem('corpo.theme') === 'light') document.documentElement.classList.remove('dark')
} catch { /* A private window can refuse the storage. Then it stays dark. */ }
