(() => {
  const get = id => document.getElementById(id);
  const dialog = get('learningDialog');
  const lessons = {
    start: `<article><h3>Программа — это последовательность команд</h3><p>Uno выполняет блоки сверху вниз. Цвет помогает отличить действие, ожидание, условие и цикл.</p></article><article><h3>1. Подготовь схему</h3><p>Добавь Uno и светодиод. Протяни D13 к аноду, GND к катоду. Батарейка может питать модуль, но не исполняет программу.</p></article><article><h3>2. Собери команды</h3><p>Нажми «Корень», затем блок в библиотеке слева. Или перетащи блок за ⋮⋮ в нужное место. Белые поля — числа: пауза в миллисекундах и количество повторений.</p></article><article><h3>3. Проверь результат</h3><p>Нажми «Запустить». Активный блок подсвечивается. С включённым «Повторять цикл» программа повторяется; без него проходит один раз. Для изменений сначала нажми «Стоп».</p></article>`,
    blocks: `<article><h3>Выбор пина и цвета блоков</h3><p>В блоках включения и выключения выбери D8, D9 или D13. Подключи светодиод к выбранному пину и GND. Для заданий оставь D13; D2 зарезервирован для кнопки.</p><dl class="block-dictionary"><dt style="--block-color:#0ea5e9">Включить D13</dt><dd>Подаёт HIGH: подключённый к D13 светодиод загорается.</dd><dt style="--block-color:#4c97ff">Выключить D13</dt><dd>Подаёт LOW: светодиод гаснет.</dd><dt style="--block-color:#ff8c1a">Ждать [500] мс</dt><dd>Оставляет текущее состояние на указанное время. 1000 мс = 1 секунда.</dd><dt style="--block-color:#38b249">Если кнопка D2 нажата</dt><dd>Проверяет кнопку в момент выполнения: запускает «То» или «Иначе». SIG кнопки подключается к D2, GND — к земле.</dd><dt style="--block-color:#f0a000">Повторить [3] раза</dt><dd>Повторяет только вложенные команды. После цикла выполняется следующий блок.</dd></dl></article><article><h3>Аналоговый вход</h3><p>Потенциометр: VCC → 5V, GND → GND, SIG → A0. Датчик света: AO → A0 или A1. Добавь «Если» и выбери внутри «Аналоговый вход», выбери A0 > 512. В «То» включи светодиод, в «Иначе» выключи. Включи повторение и двигай ползунок. При питании от 5 В диапазон 0–1023, от батарейки 3 В — 0–614. Один вход подключай только к одному датчику.</p><p>Наведи курсор на число или ползунок и крути колесо. Shift увеличивает шаг в 10 раз.</p></article><article><h3>Как вложить блок</h3><p>Выбери «+ Внутрь» или «+ В Иначе» и нажми команду в библиотеке. Чтобы продолжить снаружи, нажми «Корень». ↑ ↓ меняют порядок, ↳ вкладывает в предыдущую скобу, ↰ выносит наружу, × удаляет.</p></article>`,
    examples: `<article><h3>Мигающий светодиод</h3><p>Подключение: D13 → анод, GND → катод. Включи повторение всей программы.</p><ol class="example-stack"><li>Включить D13</li><li>Ждать 500 мс</li><li>Выключить D13</li><li>Ждать 500 мс</li></ol><p>Свет горит полсекунды и гаснет на полсекунды.</p></article><article><h3>Свет по кнопке</h3><p>Добавь условие «Если кнопка D2 нажата». В «То» положи включение D13, в «Иначе» — выключение. Включи повторение программы. Запусти и удерживай кнопку на схеме.</p></article><article><h3>Три вспышки</h3><p>Добавь «Повторить 3 раза». Внутрь помести четыре команды из примера мигания. Сними «Повторять цикл», чтобы серия прошла только один раз.</p><div class="example-nest"><b>Повторить 3 раза</b><div>Включить D13<br>Ждать 500 мс<br>Выключить D13<br>Ждать 500 мс</div></div></article>`,
    errors: `<article><h3>Светодиод не горит</h3><p>Проверь D13 → анод и GND → катод. Убедись, что есть команда включения и пауза перед выключением. Другой контакт Uno не управляется блоком D13.</p></article><article><h3>Блок оказался не там</h3><p>Посмотри строку «Вставка». Нажми «Корень» для основной последовательности или нужную ветку. Перемести уже добавленный блок за ⋮⋮ либо кнопками ↑ ↓ ↳ ↰.</p></article><article><h3>Цикл не заканчивается</h3><p>«Повторить 3 раза» ограничивает внутренний цикл. Галочка «Повторять цикл» снова запускает всю программу. Сними её для одного прохода.</p></article><article><h3>Кнопка не реагирует</h3><p>Кнопка: SIG → D2, GND → GND. Для кнопки включи повторение и удерживай её.</p></article><article><h3>Где блоки датчика и сервопривода?</h3><p>Для потенциометра и датчика есть блок «Если» и внутри него «Аналоговый вход»: выбери A0/A1 и порог 0–1023. Подключи VCC к 5V, GND к GND, SIG потенциометра или AO датчика к выбранному входу. Серво пока управляется ползунком. Для выхода можно выбрать D8, D9 или D13; D2 используется кнопкой. Текст внизу — просмотр сгенерированного Arduino-кода, а не поле ввода.</p></article>`
  };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function demonstration(mode) {
    const executing = mode === 'run';
    const nested = mode === 'nest';
    const description = executing ? 'Команды выполняются по очереди: светодиод включается, затем выключается.' : nested ? 'Перетащи команду внутрь скобы цикла — она будет повторяться.' : 'Зажми блок в библиотеке, перетащи на холст и отпусти.';
    return `<figure class="lesson-animation ${mode}${motion.matches ? ' paused' : ''}">
      <figcaption>${description}</figcaption>
      <svg viewBox="0 0 480 210" role="img" aria-label="${description}">
        <rect x="6" y="6" width="468" height="198" rx="10" class="demo-bg"/>
        ${executing ? `<g class="demo-command demo-on"><rect x="24" y="30" width="270" height="46" rx="6"/><text x="38" y="59">Включить D13 · ждать 500 мс</text></g><g class="demo-command demo-off"><rect x="24" y="106" width="270" height="46" rx="6"/><text x="38" y="135">Выключить D13 · ждать 500 мс</text></g><path d="M384 117v50m24-50v50" stroke="#94a3b8" stroke-width="5"/><circle class="demo-lamp" cx="396" cy="90" r="32"/>` : `<text x="24" y="35" class="demo-label">Библиотека</text><text x="254" y="35" class="demo-label">${nested ? 'Повторить 3 раза' : 'Программа'}</text><rect x="24" y="60" width="190" height="44" rx="6" fill="#0284c7" opacity=".25"/><rect x="254" y="70" width="196" height="110" rx="6" class="demo-drop"/>${nested ? '<path d="M444 55H244v134h200" fill="none" stroke="#f0a000" stroke-width="12"/>' : ''}<g class="demo-moving"><rect width="190" height="44" rx="6" fill="#0284c7"/><text x="12" y="28">⋮⋮ Включить D13</text><path class="demo-pointer" d="M90 28v29l8-8 7 15 7-4-7-14h12z" fill="white" stroke="#0f172a" stroke-width="2"/></g>`}
      </svg><button type="button" class="demo-toggle" aria-pressed="${motion.matches}">${motion.matches ? 'Продолжить анимацию' : 'Пауза анимации'}</button>
    </figure>`;
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('.demo-toggle');
    if (!button) return;
    const paused = button.closest('.lesson-animation').classList.toggle('paused');
    button.setAttribute('aria-pressed', String(paused));
    button.textContent = paused ? 'Продолжить анимацию' : 'Пауза анимации';
  });
  function selectLesson(name) {
    get('lessonContent').innerHTML = demonstration({start:'drag', blocks:'nest', examples:'run', errors:'nest'}[name]) + lessons[name];
    get('lessonContent').scrollTop = 0;
    dialog.querySelectorAll('[data-lesson]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lesson === name)));
  }
  dialog.querySelectorAll('[data-lesson]').forEach(button => button.addEventListener('click', () => selectLesson(button.dataset.lesson)));
  get('openLearning').onclick = () => { selectLesson('start'); dialog.showModal(); };
  get('closeLearning').onclick = get('finishLearning').onclick = () => dialog.close();
  const steps = [
    ['#blocks', 'Библиотека команд', 'Здесь находятся все доступные блоки. Нажми команду, чтобы добавить её в выбранную ветку, или перетащи на холст.'],
    ['#root-list', 'Основная последовательность', '«Корень» выбирает вставку в основу программы. Нажимай его после работы с вложенными ветками.'],
    ['#cbCanvasArea', 'Собирай сверху вниз', 'Перемещай блоки за ⋮⋮. В белых полях меняй паузу и число повторений. Для вложения выбери «+ Внутрь» или «+ В Иначе».'],
    ['#cbTargetIndicator', 'Проверяй место вставки', 'Эта строка показывает, куда попадёт следующая команда из библиотеки.'],
    ['#repeat', 'Повторять всю программу', 'С галочкой Uno выполняет последовательность снова и снова. Без галочки — один раз. Это отдельная настройка от блока «Повторить».'],
    ['#run', 'Запускай и наблюдай', 'Подготовь подключения на вкладке «Схема», затем нажми «Запустить». Перед изменениями нажми «Стоп». Тур сам ничего не запускает.'],
    ['#code', 'Посмотри Arduino-код', 'Здесь отображается код собранных блоков. Его можно скопировать. Теперь попробуй пример мигания из обучения.']
  ];
  let step = 0, target = null;
  const tour = get('learningTour');
  const ring = document.createElement('div');
  ring.className = 'tour-focus-ring'; ring.hidden = true;
  ring.setAttribute('aria-hidden', 'true'); document.body.append(ring);
  const tourDemo = document.createElement('div');
  get('tourText').after(tourDemo);
  function positionRing() {
    if (tour.hidden || !target) return;
    const rect = target.getBoundingClientRect();
    Object.assign(ring.style, {left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px'});
  }
  document.addEventListener('scroll', positionRing, true);
  window.addEventListener('resize', positionRing);
  function showStep() {
    target?.classList.remove('tour-highlight');
    const [selector, title, text] = steps[step];
    target = document.querySelector(selector);
    target.classList.add('tour-highlight');
    target.scrollIntoView({block: 'center', behavior: motion.matches ? 'instant' : 'smooth'});
    ring.hidden = false;
    positionRing();
    tourDemo.innerHTML = demonstration(step < 2 ? 'drag' : step < 4 ? 'nest' : 'run');
    get('tourTitle').textContent = title;
    get('tourText').textContent = text;
    get('tourProgress').textContent = `Шаг ${step + 1} из ${steps.length}`;
    get('prevTour').disabled = step === 0;
    get('nextTour').textContent = step === steps.length - 1 ? 'Завершить' : 'Далее';
    get('tourTitle').focus({preventScroll:true});
  }
  function closeTour() { tour.hidden = true; ring.hidden = true; tourDemo.replaceChildren(); target?.classList.remove('tour-highlight'); get('openLearning').focus({preventScroll:true}); }
  get('startTour').onclick = () => { dialog.close(); get('viewProgram').click(); tour.hidden = false; step = 0; showStep(); };
  get('prevTour').onclick = () => { if (step > 0) { step--; showStep(); } };
  get('nextTour').onclick = () => { if (step === steps.length - 1) closeTour(); else { step++; showStep(); } };
  get('closeTour').onclick = closeTour;
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !tour.hidden) closeTour(); });
  document.querySelectorAll('.editor-tabs button, #viewGuide').forEach(button => button.addEventListener('click', () => { if (!tour.hidden) closeTour(); }));
})();
