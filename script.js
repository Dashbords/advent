(() => {
  const tasks = [
    'Наряди ёлочку.', 'Повесь в комнате гирлянду.', 'Напиши письмо Деду Морозу.',
    'Приготовь новогоднее какао.', 'Сделай кормушку и покорми птичек.', 'Выучи стих про Новый год.',
    'Новогодний леденец (подарочек).', 'Вырасти кристаллы в форме ёлочки.', 'Придумай и запиши 3 желания на год.',
    'Многоцветная ручка (подарочек).', 'Разузнай интересные факты про Новый год и год Козы.',
    'Нарисуй открытки для всей семьи и близких друзей.', 'Слепи снеговика.', 'Поиграй в любимую настольную игру.',
    'Собери новогодний пазл.', 'Выбери песню для новогоднего танца и включи её.',
    'Авторская кружка: раскрась по-своему.', 'Прочти книгу про зиму или Новый год.', 'Испеки имбирное печенье.',
    'Устрой семейную прогулку по новогоднему городу.', 'Сотри чёрный слой — открой сказку (гравюра).',
    'Составь список семейных развлечений на новогодние каникулы.', 'Новогодний конструктор (подарочек).',
    'Сделай «капсулу времени»: положи в конверт записку себе в будущее.', 'Спиннер (подарочек).',
    'Наведи порядок в своей комнате.', 'Сделай фото своей комнаты (для сравнения в следующем году).',
    'Футболка (подарочек).', 'Посмотри новогодний фильм.', 'Опыт «Снежное чудо».',
    'Новый год уже на пороге! Проверь, всё ли готово к долгожданной встрече!'
  ];
const adultDays = new Set([2, 4, 5, 8, 19, 30]);
  const calendar = document.getElementById('calendar');
  const card = document.getElementById('card');
  const title = document.getElementById('card-title');
  const content = document.getElementById('card-content');
  const adult = document.getElementById('adult');
  const illustration = document.getElementById('card-illustration');
  const doneButton = document.getElementById('done');
  const counter = document.getElementById('counter');
  const warning = document.getElementById('storage-warning');
  const storageKey = 'advent-calendar-2026';
  let opened = new Set();
  let completed = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const validDays = value => Array.isArray(value) ? value.filter(day => Number.isInteger(day) && day >= 1 && day <= 31) : [];
    opened = new Set(validDays(saved.opened));
    completed = new Set(validDays(saved.completed));
    for (const day of completed) opened.add(day);
    localStorage.setItem(storageKey, JSON.stringify({ opened: [...opened], completed: [...completed] }));
  } catch { warning.hidden = false; }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify({ opened: [...opened], completed: [...completed] })); }
    catch { warning.hidden = false; }
  }
  let selected = null;
  const available = day => Date.now() >= new Date(2026, 11, day, 7).getTime();
  function update() {
    for (const button of calendar.children) {
      const day = Number(button.dataset.day);
      const isAvailable = available(day);
      const state = !isAvailable ? 'closed' : completed.has(day) ? 'done' : opened.has(day) ? 'opened' : 'available';
      const labels = { closed: 'закрыт', available: 'доступен', opened: 'открыт', done: 'выполнен' };
      button.dataset.available = String(isAvailable);
      button.dataset.state = state;
      const icons = { closed: '🔒', available: '✨', opened: '📖', done: '✅' };
      button.textContent = `${day} ${icons[state]}`;
      button.setAttribute('aria-label', `День ${day}: ${labels[state]}`);
    }
    counter.textContent = `Выполнено: ${completed.size} из 31`;
    if (card.open && selected !== null && !available(selected)) showDay(selected);
  }
  function showDay(day) {
    selected = day;
    title.textContent = `${day} декабря`;
    const open = available(day);
    content.textContent = open ? tasks[day - 1] : `Секрет откроется ${day} декабря 2026 в 7:00`;
    illustration.hidden = !open;
    if (open) {
      const transparentDays = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 28, 29, 30, 31]);
      illustration.classList.toggle('gift', transparentDays.has(day));
      illustration.classList.toggle('full-scene', day === 11 || day === 14);
      illustration.style.aspectRatio = '1';
      illustration.style.width = 'min(100%, 270px)';
      illustration.style.backgroundImage = `var(--illustration-${day})`;
      illustration.style.backgroundSize = 'contain';
      illustration.style.backgroundPosition = 'center';
    }
    adult.hidden = !open || !adultDays.has(day);
    doneButton.hidden = !open;
    if (open && !opened.has(day)) { opened.add(day); save(); update(); }
    doneButton.setAttribute('aria-pressed', String(completed.has(day)));
    doneButton.textContent = completed.has(day) ? 'Выполнено ✓' : 'Отметить выполненным';
    if (!card.open) { card.showModal(); (open ? doneButton : document.getElementById('close')).focus(); }
  }
  tasks.forEach((_, i) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'day'; button.dataset.day = i + 1;
    button.textContent = i + 1;
    button.addEventListener('click', () => { update(); showDay(i + 1); });
    calendar.appendChild(button);
  });
  doneButton.addEventListener('click', () => {
    if (selected === null || !available(selected)) { update(); return; }
    if (completed.has(selected)) completed.delete(selected); else completed.add(selected);
    save();
    doneButton.setAttribute('aria-pressed', String(completed.has(selected)));
    doneButton.textContent = completed.has(selected) ? 'Выполнено ✓' : 'Отметить выполненным';
    update();
  });
  document.getElementById('close').addEventListener('click', () => card.close());
  card.addEventListener('close', () => { if (!card.open) selected = null; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
  setInterval(update, 30000);
  update();
})();















