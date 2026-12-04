// Bounded, synchronous evaluation: no audio, timers or changes to the user's program.
function evaluateAssignmentProgram(list, buttonPressed, analogInputs = {a0: 0, a1: 0}) {
  const trace = [];
  const outputs = {d8: false, d9: false, d13: false};
  let value = false, time = 0, budget = 10000;
  function execute(sequence, depth = 0) {
    if (depth > 40) throw new Error('Слишком глубокая вложенность блоков.');
    for (const block of sequence) {
      if (--budget < 0) throw new Error('Слишком много повторений для проверки. Уменьши число повторов.');
      if (block.type === 'analog') {
        const input = analogInputs[block.analogPin];
        if (!Number.isFinite(input)) throw new Error('Выбери A0 или A1.');
        const yes = ({'>': input > block.threshold, '<': input < block.threshold, '>=': input >= block.threshold, '<=': input <= block.threshold})[block.operator];
        execute(yes ? block.body : block.other, depth + 1);
        continue;
      }
      if (block.type === 'high' || block.type === 'low') {
        const pin = block.pin || 'd13';
        outputs[pin] = block.type === 'high';
        value = outputs.d13; trace.push({kind: 'set', pin, value, time, outputs: {...outputs}});
      } else if (block.type === 'wait') {
        const ms = Number(block.ms);
        if (!Number.isFinite(ms) || ms < 0) throw new Error('В паузе должно быть неотрицательное число миллисекунд.');
        trace.push({kind: 'hold', value, ms, outputs: {...outputs}}); time += ms;
      } else if (block.type === 'condition') execute(buttonPressed ? block.body : block.other, depth + 1);
      else if (block.type === 'loop') {
        const times = Number(block.times);
        if (!Number.isInteger(times) || times < 0 || times > 10000) throw new Error('Проверь число повторений: нужно целое число от 0 до 10000.');
        for (let i = 0; i < times; i++) { if (--budget < 0) throw new Error('Слишком много повторений для проверки.'); execute(block.body, depth + 1); }
      }
    }
  }
  try { execute(list); return {trace, value, outputs, error: null}; }
  catch (error) { return {trace: [], value: false, error: error.message}; }
}
(() => {
  const get = id => document.getElementById(id);
  const taskGuides = [
    {title:'Зажги светодиод', goal:'Собери простое устройство с программным управлением.', parts:'Uno и один светодиод', wires:[], program:['Включить D13'], repeat:true, observe:'Светодиод должен загореться. Команда HIGH подаёт высокий уровень на выбранный выход.'},
    {title:'Мигающий маячок', goal:'Научись управлять временем работы устройства.', parts:'Uno и один светодиод', wires:[], program:['Включить D13','Ждать 500 мс','Выключить D13','Ждать 500 мс'], repeat:true, observe:'Свет должен загораться и гаснуть каждые полсекунды. Без пауз переключение слишком быстрое для глаза.'},
    {title:'Свет по кнопке', goal:'Научись принимать решение по входному сигналу.', parts:'Uno, один светодиод и кнопку', wires:[['D2','Кнопка · SIG'],['GND','Кнопка · GND']], program:['Если кнопка D2 нажата','  То: Включить D13','  Иначе: Выключить D13'], repeat:true, observe:'Вернись на схему и удерживай кнопку. При нажатии свет горит, после отпускания гаснет.'},
    {title:'Три вспышки', goal:'Повтори группу команд заданное число раз.', parts:'Uno и один светодиод', wires:[], program:['Повторить 3 раза','  Включить D13','  Ждать 300 мс','  Выключить D13','  Ждать 300 мс'], repeat:false, observe:'Сосчитай три вспышки. После серии свет должен погаснуть. Повторение всей программы должно быть выключено.'},
    {title:'Два маячка', goal:'Управляй двумя независимыми выходами.', parts:'Uno и два светодиода', wires:[['D8','Светодиод 2 · Анод'],['GND','Светодиод 2 · Катод']], program:['Выключить D8','Включить D13','Ждать 500 мс','Выключить D13','Включить D8','Ждать 500 мс'], repeat:true, observe:'Светодиоды должны загораться по очереди. В каждом блоке проверь выбранный пин: D13 или D8.'},
    {title:'Потенциометр-переключатель', goal:'Преврати положение ручки в команду устройству.', parts:'Uno, светодиод и потенциометр', wires:[['5V','Потенциометр · VCC'],['GND','Потенциометр · GND'],['A0','Потенциометр · SIG']], program:['Если A0 > 512','  То: Включить D13','  Иначе: Выключить D13'], repeat:true, analog:true, observe:'Двигай ползунок потенциометра: ниже половины свет погашен, выше — включён. Порог 512 — примерно середина шкалы АЦП 0–1023.'},
    {title:'Автоматический ночник', goal:'Создай систему, которая реагирует на окружающую среду.', parts:'Uno, светодиод и датчик освещённости', wires:[['5V','Датчик света · VCC'],['GND','Датчик света · GND'],['A1','Датчик света · AO']], program:['Если A1 < 400','  То: Включить D13','  Иначе: Выключить D13'], repeat:true, analog:true, observe:'Уменьши освещённость ползунком: при показании ниже 400 свет включится. При 400 и выше — погаснет. Здесь меньшее число означает более тёмную среду.'}
  ];
  function escapeTaskText(text) { return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'); }
  function wireVisual(pairs) {
    const height = 42 + pairs.length * 52;
    return `<svg class="task-wire-picture" viewBox="0 0 360 ${height}" role="img" aria-label="Контакты Uno слева, контакты модулей справа. Каждая строка — отдельный провод."><text x="12" y="22">UNO</text><text x="150" y="22">КОМПОНЕНТЫ</text>${pairs.map(([from,to],i) => {
      const y = 44 + i*52;
      return `<g><rect x="5" y="${y}" width="68" height="34" rx="6"/><rect x="144" y="${y}" width="211" height="34" rx="6"/><path d="M73 ${y+17} H144" stroke="${from==='GND'?'#8793a6':from==='5V'?'#ec6559':'#38bdf8'}" stroke-width="3"/><circle cx="73" cy="${y+17}" r="4"/><circle cx="144" cy="${y+17}" r="4"/><text x="16" y="${y+22}">${from}</text><text x="153" y="${y+22}">${to}</text></g>`;
    }).join('')}</svg>`;
  }
  function programVisual(commands) {
    return `<div class="task-program-picture" aria-label="Пример порядка и вложенности блоков">${commands.map(command => {
      const color = command.includes('Ждать') ? 'wait' : command.includes('Повторить') ? 'loop' : command.startsWith('Если') ? 'if' : command.includes('Выключить') ? 'low' : 'high';
      return `<div class="task-demo-block ${color}${command.startsWith('  ') ? ' nested' : ''}">${escapeTaskText(command.trim())}</div>`;
    }).join('')}</div>`;
  }
  function renderTaskGuide(task) {
    const guide = taskGuides[task];
    const pairs = [['D13','Светодиод · Анод'],['GND','Светодиод · Катод'], ...guide.wires];
    return `<h3>${task+1}. ${guide.title}</h3><p>${guide.goal}</p><ol class="task-steps">
      <li><b>Добавь компоненты</b><p>На схеме нужны ${guide.parts}. Если они уже есть, используй их — добавлять заново не нужно.</p><details><summary>Не понятно? Как добавить</summary><p>Нажми карточку компонента слева. Перемещай его за название. Если меняешь схему, сначала нажми «Стоп».</p></details></li>
      <li><b>Соедини контакты</b><p>Зажми контакт Uno и протяни провод до контакта модуля. GND — общий минус, VCC — питание, SIG/AO — сигнал.</p><ul>${pairs.map(([a,b])=>`<li>${a} → ${b}</li>`).join('')}</ul><details><summary>Показать схему проводов</summary>${wireVisual(pairs)}<p>Каждая линия — отдельное соединение. Неверный провод можно удалить кликом.</p></details></li>
      <li><b>Собери программу</b><p>Перейди во вкладку «Программа». Для начала новой последовательности нажми «Очистить блоки» — только если старая программа больше не нужна. Затем выбери «Корень».</p><p>${guide.analog ? 'Добавь «Если», внутри выбери «Аналоговый вход». Настрой вход, знак и порог по примеру ниже.' : task === 2 ? 'Добавь «Если», внутри выбери «Кнопка D2 нажата».' : task === 3 ? 'Добавь «Повторить» и задай 3. Все четыре команды помести внутрь цикла.' : 'Добавляй команды сверху вниз. В блоках включения и выключения выбирай нужный пин.'}</p><details><summary>Показать пример блоков</summary>${programVisual(guide.program)}<p>${[2,5,6].includes(task) ? 'Нажми «🎯 То» и добавь включение. Затем выбери «Иначе» и добавь выключение. Отступ показывает вложение.' : task===3 ? 'Выбери «🎯 В цикле», затем добавь команды. Отступ показывает, что они внутри цикла.' : 'Порядок важен. Перетаскивай команды за ⋮⋮. 500 мс — половина секунды.'}</p></details></li>
      <li><b>Настрой повторение и запусти</b><p>${guide.repeat ? 'Включи' : 'Сними'} галочку «Повторять цикл». Нажми «Запустить» и вернись к схеме.</p><p>${guide.observe}</p></li>
      <li><b>Проверь задание</b><p>Открой «Практикум» и нажми «Проверить задание». Исправь пункты с кружком и проверь снова. Для изменения блоков или проводов сначала останови симуляцию.</p></li>
    </ol><section class="task-solution"><h4>Не получается собрать блоки?</h4><p>Посмотри, как собрать решение по шагам. Показ не изменяет твою программу.</p><button type="button" data-solution="start">▶ Показать сборку решения</button><div class="solution-player" hidden><p class="solution-caption" aria-live="polite"></p><div class="solution-stage"></div><div class="solution-controls"><button type="button" data-solution="pause">Пауза</button><button type="button" data-solution="next">Следующий шаг</button><button type="button" data-solution="restart">Сначала</button></div></div></section>`;
  }
  ['Три вспышки', 'Два маячка', 'Потенциометр-переключатель', 'Автоматический ночник'].forEach((name, i) => {
    const option = document.createElement('option'); option.value = String(i + 3); option.textContent = `${i + 4}. ${name}`; get('assignmentSelect').append(option);
  });
  let solutionTimer = null;
  let solutionStep = 0;
  let solutionPlaying = false;
  function stopSolution() { clearTimeout(solutionTimer); solutionTimer = null; solutionPlaying = false; }
  function showSolutionStep() {
    const guide = taskGuides[Number(get('assignmentSelect').value)];
    const player = get('assignmentBrief').querySelector('.solution-player');
    const stage = player.querySelector('.solution-stage');
    player.hidden = false;
    stage.innerHTML = programVisual(guide.program.slice(0, solutionStep));
    stage.querySelector('.task-demo-block:last-child')?.classList.add('solution-arriving');
    const command = guide.program[solutionStep - 1] || '';
    const where = command.includes('Иначе:') ? 'Выбери ветку «Иначе» и добавь выключение.' : command.includes('То:') ? 'Выбери ветку «То» и добавь включение.' : command.startsWith('  ') ? 'Добавь команду внутрь цикла, выбрав «В цикле».' : 'Добавь блок в основную последовательность («Корень»).';
    player.querySelector('.solution-caption').textContent = solutionStep <= guide.program.length ? `Шаг ${solutionStep} из ${guide.program.length + 1}. ${command.trim()}. ${where}` : `Готово! ${guide.repeat ? 'Включи' : 'Выключи'} «Повторять цикл», затем запусти программу. Повтори сборку на своём холсте.`;
    const done = solutionStep > guide.program.length;
    if (done) stopSolution();
    player.querySelector('[data-solution="pause"]').textContent = solutionPlaying ? 'Пауза' : 'Продолжить';
    player.querySelector('[data-solution="pause"]').disabled = done;
    player.querySelector('[data-solution="next"]').disabled = done;
    if (solutionPlaying) solutionTimer = setTimeout(() => { solutionStep++; showSolutionStep(); }, 2400);
  }
  get('assignmentBrief').addEventListener('click', event => {
    const action = event.target.closest('[data-solution]')?.dataset.solution;
    if (!action) return;
    const wasPlaying = solutionPlaying;
    stopSolution();
    if (action === 'start' || action === 'restart') {
      solutionStep = 1;
      solutionPlaying = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    } else if (action === 'pause') solutionPlaying = !wasPlaying;
    else if (action === 'next') solutionStep++;
    showSolutionStep();
  });
  function pauseHiddenSolution() {
    if (!solutionPlaying || (!document.hidden && document.body.classList.contains('practice-open'))) return;
    stopSolution();
    const button = get('assignmentBrief').querySelector('[data-solution="pause"]');
    if (button) button.textContent = 'Продолжить';
  }
  document.addEventListener('visibilitychange', pauseHiddenSolution);
  new MutationObserver(pauseHiddenSolution).observe(document.body, {attributes:true, attributeFilter:['class']});
  let hintLevel = 0;
  let lastProblem = '';
  function refresh() { hintLevel = 0; lastProblem = ''; stopSolution(); get('assignmentBrief').innerHTML = renderTaskGuide(Number(get('assignmentSelect').value)); get('assignmentResults').replaceChildren(); get('nextAssignment').hidden = true; }
  get('assignmentWork').onclick = () => get('viewProgram').click();

  refresh();
  get('assignmentSelect').onchange = refresh;
  get('nextAssignment').onclick = () => { get('assignmentSelect').value = String(Math.min(taskGuides.length - 1, Number(get('assignmentSelect').value) + 1)); refresh(); };
  get('checkAssignment').onclick = () => {
    const task = Number(get('assignmentSelect').value);
    const nodes = [...parts.values()];
    const checks = [];
    function check(ok, good, fix, kind = 'program') { checks.push({ok, text: ok ? good : fix, kind}); }
    check(parts.has('uno'), 'Uno добавлена.', 'Добавь плату Uno из библиотеки компонентов.', 'wiring');
    const leds = nodes.filter(node => node.dataset.type === 'led');
    check(leds.some(node => connected(node, 'anode', 'cathode', 'd13')), 'Светодиод подключён к D13 и GND.', 'Подключи анод к D13, катод к GND у одного светодиодного модуля.', 'wiring');
    check(blocks.length > 0, 'Программа содержит команды.', 'Добавь блоки во вкладке «Программа».');
    const released = evaluateAssignmentProgram(blocks, false);
    const held = evaluateAssignmentProgram(blocks, true);
    check(!released.error && !held.error, 'Блоки можно выполнить.', released.error || held.error);
    if (!released.error && !held.error) {
      if (task === 0) check(released.value, 'В конце программы светодиод включён.', 'Программа должна включить D13 и оставить его включённым.');
      if (task === 1) {
        const lit = released.trace.findIndex(event => event.kind === 'hold' && event.value && event.ms >= 200);
        const dark = released.trace.findIndex((event, index) => index > lit && event.kind === 'hold' && !event.value && event.ms >= 200);
        check(lit >= 0 && dark > lit, 'Есть паузы со включённым и выключенным светом.', 'Добавь включение, паузу ≥ 200 мс, выключение и ещё паузу ≥ 200 мс.');
      }
      if (task === 2) {
        check(nodes.some(node => node.dataset.type === 'key' && connected(node, 'signal', 'ground', 'd2')), 'Кнопка подключена к D2 и GND.', 'Подключи SIG кнопки к D2, её GND к GND Uno.', 'wiring');
        check(held.value && held.trace.some(event => event.kind === 'set' && event.value), 'При нажатии свет включается.', 'В ветке «То» включи D13.');
        check(!released.value && released.trace.some(event => event.kind === 'set' && !event.value), 'После отпускания свет выключается.', 'В ветке «Иначе» явно выключи D13.');
      }
    }
    if (task === 3 && !released.error) {
      const holds = released.trace.filter(event => event.kind === 'hold' && event.ms > 0);
      const phases = [];
      for (const event of holds) {
        if (phases.length && phases.at(-1).value === event.value) phases.at(-1).ms += event.ms;
        else phases.push({value: event.value, ms: event.ms});
      }
      if (phases[0]?.value === false) phases.shift();
      check(phases.length === 6 && phases.every((event, i) => event.value === (i % 2 === 0) && event.ms >= 200) && !released.value,
        'Три вспышки с паузами; в конце свет погашен.', 'Нужны ровно три включения и три выключения, каждое минимум на 200 мс.');
      check(!get('repeat').checked, 'Один проход программы.', 'Сними «Повторять цикл», чтобы серия не повторялась бесконечно.');
    }
    if (task === 4 && !released.error) {
      check(leds.some(node => connected(node, 'anode', 'cathode', 'd8')), 'Второй светодиод подключён к D8 и GND.', 'Добавь второй светодиод: анод → D8, катод → GND.', 'wiring');
      const first = released.trace.findIndex(e => e.kind === 'hold' && e.ms >= 200 && e.outputs.d13 && !e.outputs.d8);
      check(first >= 0 && released.trace.some((e, i) => i > first && e.kind === 'hold' && e.ms >= 200 && !e.outputs.d13 && e.outputs.d8),
        'Светодиоды горят по очереди.', 'Удерживай сначала только D13, затем только D8 минимум по 200 мс.');
    }
    if (task === 5 || task === 6) {
      const type = task === 5 ? 'potentiometer' : 'lightSensor';
      const pin = task === 5 ? 'a0' : 'a1';
      const sensors = nodes.filter(node => ['potentiometer', 'lightSensor'].includes(node.dataset.type) && wires.get(pinOf(node, node.dataset.type === 'potentiometer' ? 'SIG' : 'AO')) === pin);
      check(sensors.length === 1 && sensors[0].dataset.type === type && connected(sensors[0], 'VCC', 'GND', 'vcc'),
        'Датчик подключён к нужному входу и питанию 5 В.', `Подключи один ${task === 5 ? 'потенциометр (SIG)' : 'датчик света (AO)'} к ${pin.toUpperCase()}, VCC к 5V и GND к GND.`, 'wiring');
      for (const value of task === 5 ? [0, 512, 513, 1023] : [0, 399, 400, 1023]) {
        const expected = task === 5 ? value > 512 : value < 400;
        const result = evaluateAssignmentProgram(blocks, false, {a0: 0, a1: 0, [pin]: value});
        check(!result.error && result.value === expected && result.trace.some(e => e.kind === 'set' && e.pin === 'd13' && e.value === expected),
          `${pin.toUpperCase()} = ${value}: свет ${expected ? 'включён' : 'выключен'}.`,
          `${pin.toUpperCase()} = ${value}: нужно явно ${expected ? 'включить' : 'выключить'} D13. Проверь вход, знак сравнения, порог и обе ветки.`);
      }
    }
    if (task > 0 && task !== 3) check(get('repeat').checked, 'Повторение программы включено.', 'Включи «Повторять цикл» во вкладке «Программа».');
    const passed = checks.every(item => item.ok);
    const result = get('assignmentResults'); result.replaceChildren();
    const title = document.createElement('h3'); title.textContent = passed ? '✓ Задание выполнено!' : 'Пока не всё готово'; result.append(title);
    const list = document.createElement('ul');
    for (const item of checks) { const li = document.createElement('li'); li.className = item.ok ? 'check-pass' : 'check-fix'; li.textContent = (item.ok ? '✓ ' : '○ ') + item.text; list.append(li); }
    result.append(list);
    if (passed) { hintLevel = 0; lastProblem = ''; }
    else {
      const problem = checks.find(item => !item.ok);
      // A new problem starts with a small hint; repeated attempts reveal more help.
      hintLevel = problem.text === lastProblem ? Math.min(3, hintLevel + 1) : 1;
      lastProblem = problem.text;
      const help = document.createElement('section');
      help.className = 'assignment-help';
      result.prepend(help);
      function renderHelp() {
        const guide = taskGuides[task];
        help.replaceChildren();
        const heading = document.createElement('h3'); heading.textContent = 'Разберёмся вместе'; help.append(heading);
        const advice = document.createElement('p'); advice.textContent = `Начни с этого: ${problem.text}`; help.append(advice);
        const note = document.createElement('p'); note.textContent = 'Останови симуляцию, исправь этот пункт и нажми «Проверить задание» ещё раз. Твоя работа сохранится.'; help.append(note);
        if (hintLevel >= 2) {
          const detail = document.createElement('p');
          detail.textContent = problem.kind === 'wiring'
            ? 'Слева показаны контакты Uno, справа — контакты модулей. Протяни каждый провод между соответствующими контактами. Ошибочный провод удали кликом.'
            : `Команды выполняются сверху вниз. Проверь выбранный пин и вложенность: отступ означает ветку условия или тело цикла. ${guide.repeat ? 'Включи' : 'Выключи'} «Повторять цикл».`;
          help.append(detail);
          const visual = document.createElement('div');
          visual.innerHTML = problem.kind === 'wiring' ? wireVisual([['D13','Светодиод · Анод'],['GND','Светодиод · Катод'], ...guide.wires]) : programVisual(guide.program);
          help.append(visual);
        }
        if (hintLevel < 3) {
          const more = document.createElement('button'); more.type = 'button'; more.textContent = hintLevel === 1 ? 'Не понятно — покажи пример' : 'Показать сборку блоков по шагам';
          more.onclick = () => { hintLevel++; renderHelp(); }; help.append(more);
        } else {
          const play = document.createElement('button'); play.type = 'button'; play.textContent = 'Смотреть анимацию решения';
          play.onclick = () => {
            const start = get('assignmentBrief').querySelector('[data-solution="start"]');
            start.click(); start.scrollIntoView({block: 'nearest'});
          }; help.append(play);
        }
      }
      renderHelp();
    }
    get('nextAssignment').hidden = !passed || task === taskGuides.length - 1;
  };
})();
