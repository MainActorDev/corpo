// Loaded before the page is drawn, so that it never shows in the wrong theme or size first. Dark is the start.
try {
  if (localStorage.getItem('corpo.theme') === 'light') document.documentElement.classList.remove('dark')
  if (localStorage.getItem('corpo.chats') === 'large') document.documentElement.classList.add('large-chats')
} catch { /* A private window can refuse the storage. Then it stays as it is. */ }
