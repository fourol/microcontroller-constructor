// Bounded, synchronous evaluation: no audio, timers or changes to the user's program.
function evaluateAssignmentProgram(list, buttonPressed) {
  const trace = [];
  let value = false, time = 0, budget = 10000;
  function execute(sequence, depth = 0) {
    if (depth > 40) throw new Error('Слишком глубокая вложенность блоков.');
    for (const block of sequence) {
      if (--budget < 0) throw new Error('Слишком много повторений для проверки. Уменьши число повторов.');
      if (block.type === 'analog') throw new Error('В этих заданиях используй условие кнопки D2; аналоговый вход проверяй в симуляции.');
      if (block.type === 'high' || block.type === 'low') {
        if ((block.pin || 'd13') !== 'd13') continue;
        value = block.type === 'high'; trace.push({kind: 'set', value, time});
      } else if (block.type === 'wait') {
        const ms = Number(block.ms);
        if (!Number.isFinite(ms) || ms < 0) throw new Error('В паузе должно быть неотрицательное число миллисекунд.');
        trace.push({kind: 'hold', value, ms}); time += ms;
      } else if (block.type === 'condition') execute(buttonPressed ? block.body : block.other, depth + 1);
      else if (block.type === 'loop') {
        const times = Number(block.times);
        if (!Number.isInteger(times) || times < 0 || times > 10000) throw new Error('Проверь число повторений: нужно целое число от 0 до 10000.');
        for (let i = 0; i < times; i++) { if (--budget < 0) throw new Error('Слишком много повторений для проверки.'); execute(block.body, depth + 1); }
      }
    }
  }
  try { execute(list); return {trace, value, error: null}; }
  catch (error) { return {trace: [], value: false, error: error.message}; }
}
(() => {
  const get = id => document.getElementById(id);
  const briefs = [
    '<h3>Зажги светодиод</h3><p>Добавь Uno и светодиодный модуль. Соедини D13 с анодом, GND с катодом этого же модуля. Собери программу, после которой светодиод остаётся включённым.</p><p><b>Подсказка:</b> достаточно блока «Включить D13».</p>',
    '<h3>Мигающий маячок</h3><p>Используй ту же схему. Светодиод должен включаться минимум на 200 мс, затем выключаться минимум на 200 мс. Включи «Повторять цикл».</p><p><b>Подсказка:</b> включить → ждать 500 → выключить → ждать 500.</p>',
    '<h3>Свет по кнопке</h3><p>Сохрани подключение светодиода. Добавь кнопку: SIG → D2, GND → GND Uno. При нажатии свет должен включаться, без нажатия — выключаться. Включи «Повторять цикл».</p><p><b>Подсказка:</b> условие с включением в «То» и выключением в «Иначе».</p>'
  ];
  function refresh() { get('assignmentBrief').innerHTML = briefs[Number(get('assignmentSelect').value)]; get('assignmentResults').replaceChildren(); get('nextAssignment').hidden = true; }
  get('assignmentWork').onclick = () => get('viewProgram').click();
  get('viewGuide').addEventListener('click', refresh);
  refresh();
  get('assignmentSelect').onchange = refresh;
  get('nextAssignment').onclick = () => { get('assignmentSelect').value = String(Math.min(2, Number(get('assignmentSelect').value) + 1)); refresh(); };
  get('checkAssignment').onclick = () => {
    const task = Number(get('assignmentSelect').value);
    const nodes = [...parts.values()];
    const checks = [];
    function check(ok, good, fix) { checks.push({ok, text: ok ? good : fix}); }
    check(parts.has('uno'), 'Uno добавлена.', 'Добавь плату Uno из библиотеки компонентов.');
    const leds = nodes.filter(node => node.dataset.type === 'led');
    check(leds.some(node => connected(node, 'anode', 'cathode', 'd13')), 'Светодиод подключён к D13 и GND.', 'Подключи анод к D13, катод к GND у одного светодиодного модуля.');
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
        check(nodes.some(node => node.dataset.type === 'key' && connected(node, 'signal', 'ground', 'd2')), 'Кнопка подключена к D2 и GND.', 'Подключи SIG кнопки к D2, её GND к GND Uno.');
        check(held.value && held.trace.some(event => event.kind === 'set' && event.value), 'При нажатии свет включается.', 'В ветке «То» включи D13.');
        check(!released.value && released.trace.some(event => event.kind === 'set' && !event.value), 'После отпускания свет выключается.', 'В ветке «Иначе» явно выключи D13.');
      }
    }
    if (task > 0) check(get('repeat').checked, 'Повторение программы включено.', 'Включи «Повторять цикл» во вкладке «Программа».');
    const passed = checks.every(item => item.ok);
    const result = get('assignmentResults'); result.replaceChildren();
    const title = document.createElement('h3'); title.textContent = passed ? '✓ Задание выполнено!' : 'Пока не всё готово'; result.append(title);
    const list = document.createElement('ul');
    for (const item of checks) { const li = document.createElement('li'); li.className = item.ok ? 'check-pass' : 'check-fix'; li.textContent = (item.ok ? '✓ ' : '○ ') + item.text; list.append(li); }
    result.append(list);
    get('nextAssignment').hidden = !passed || task === 2;
  };
})();
