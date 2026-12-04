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
  const briefs = [
    '<h3>Зажги светодиод</h3><p>Добавь Uno и светодиодный модуль. Соедини D13 с анодом, GND с катодом этого же модуля. Собери программу, после которой светодиод остаётся включённым.</p><p><b>Подсказка:</b> достаточно блока «Включить D13».</p>',
    '<h3>Мигающий маячок</h3><p>Используй ту же схему. Светодиод должен включаться минимум на 200 мс, затем выключаться минимум на 200 мс. Включи «Повторять цикл».</p><p><b>Подсказка:</b> включить → ждать 500 → выключить → ждать 500.</p>',
    '<h3>Свет по кнопке</h3><p>Сохрани подключение светодиода. Добавь кнопку: SIG → D2, GND → GND Uno. При нажатии свет должен включаться, без нажатия — выключаться. Включи «Повторять цикл».</p><p><b>Подсказка:</b> условие с включением в «То» и выключением в «Иначе».</p>'
  ];
  briefs.push(
    '<h3>Три вспышки · 3 минуты</h3><p>Светодиод на D13 должен мигнуть ровно три раза и погаснуть. Каждое включение и выключение — минимум 200 мс. Сними «Повторять цикл».</p><p><b>Подсказка:</b> «Повторить 3 раза», внутри включить D13, ждать 300, выключить D13, ждать 300.</p>',
    '<h3>Два маячка · 4 минуты</h3><p>Подключи два светодиода: аноды к D13 и D8, катоды к GND. Они должны загораться по очереди: первый горит, второй погашен, затем наоборот. Каждое состояние удерживай минимум 200 мс. Включи повторение.</p><p><b>Подсказка:</b> в блоках выбирай пин; перед включением следующего светодиода выключай предыдущий.</p>',
    '<h3>Потенциометр-переключатель · 4 минуты</h3><p>Потенциометр: VCC → 5V, GND → GND, SIG → A0. Светодиод: D13 и GND. При A0 > 512 включай свет, иначе выключай. Включи повторение.</p><p><b>Подсказка:</b> внутри блока «Если» выбери «Аналоговый вход». Проверка подставляет несколько значений, независимо от положения ползунка.</p>',
    '<h3>Автоматический ночник · 4 минуты</h3><p>Датчик света: VCC → 5V, GND → GND, AO → A1. Светодиод: D13 и GND. При A1 < 400 свет должен гореть, при 400 и выше — гаснуть. Включи повторение.</p><p><b>Подсказка:</b> в этой модели меньшее показание датчика означает меньшую освещённость.</p>'
  );
  ['Три вспышки', 'Два маячка', 'Потенциометр-переключатель', 'Автоматический ночник'].forEach((name, i) => {
    const option = document.createElement('option'); option.value = String(i + 3); option.textContent = `${i + 4}. ${name}`; get('assignmentSelect').append(option);
  });
  function refresh() { get('assignmentBrief').innerHTML = briefs[Number(get('assignmentSelect').value)]; get('assignmentResults').replaceChildren(); get('nextAssignment').hidden = true; }
  get('assignmentWork').onclick = () => get('viewProgram').click();
  get('viewGuide').addEventListener('click', refresh);
  refresh();
  get('assignmentSelect').onchange = refresh;
  get('nextAssignment').onclick = () => { get('assignmentSelect').value = String(Math.min(briefs.length - 1, Number(get('assignmentSelect').value) + 1)); refresh(); };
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
      check(leds.some(node => connected(node, 'anode', 'cathode', 'd8')), 'Второй светодиод подключён к D8 и GND.', 'Добавь второй светодиод: анод → D8, катод → GND.');
      const first = released.trace.findIndex(e => e.kind === 'hold' && e.ms >= 200 && e.outputs.d13 && !e.outputs.d8);
      check(first >= 0 && released.trace.some((e, i) => i > first && e.kind === 'hold' && e.ms >= 200 && !e.outputs.d13 && e.outputs.d8),
        'Светодиоды горят по очереди.', 'Удерживай сначала только D13, затем только D8 минимум по 200 мс.');
    }
    if (task === 5 || task === 6) {
      const type = task === 5 ? 'potentiometer' : 'lightSensor';
      const pin = task === 5 ? 'a0' : 'a1';
      const sensors = nodes.filter(node => ['potentiometer', 'lightSensor'].includes(node.dataset.type) && wires.get(pinOf(node, node.dataset.type === 'potentiometer' ? 'SIG' : 'AO')) === pin);
      check(sensors.length === 1 && sensors[0].dataset.type === type && connected(sensors[0], 'VCC', 'GND', 'vcc'),
        'Датчик подключён к нужному входу и питанию 5 В.', `Подключи один ${task === 5 ? 'потенциометр (SIG)' : 'датчик света (AO)'} к ${pin.toUpperCase()}, VCC к 5V и GND к GND.`);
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
    get('nextAssignment').hidden = !passed || task === briefs.length - 1;
  };
})();
