window.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });
});
