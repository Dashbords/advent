(() => {
  const key = 'advent-2026-storage-probe';
  const result = document.getElementById('result');
  const button = document.getElementById('save');
  function showState() {
    try {
      result.dataset.state = localStorage.getItem(key) === 'saved' ? 'saved' : 'empty';
      result.textContent = result.dataset.state === 'saved' ? 'Отметка сохранена.' : 'Отметки пока нет.';
    } catch {
      result.dataset.state = 'error';
      result.textContent = 'Сохранение недоступно.';
    }
  }
  button.addEventListener('click', () => {
    try {
      localStorage.setItem(key, 'saved');
      showState();
    } catch {
      result.dataset.state = 'error';
      result.textContent = 'Сохранение недоступно.';
    }
  });
  showState();
})();
