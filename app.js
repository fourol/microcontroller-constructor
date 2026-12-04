const byId = (id) => document.getElementById(id);
const board = byId('board');
const program = byId('program');
const canvas = byId('wires');
const blocks = [];
const parts = new Map();
const wires = new Map();

const blockMeta = {
  high:      { palClass: 'cb-pal-ai',     cbClass: 'cb-ai',     palLabel: '💡 Включить пин',               title: 'Подать HIGH на выбранный пин' },
  low:       { palClass: 'cb-pal-stmt',   cbClass: 'cb-stmt',   palLabel: '🔌 Выключить пин',              title: 'Подать LOW на выбранный пин' },
  wait:      { palClass: 'cb-pal-var',    cbClass: 'cb-var',    palLabel: '⏱ Ждать (мс)',                  title: 'Сделать паузу (delay)' },
  analog: { palClass: 'cb-pal-if', cbClass: 'cb-if', palLabel: 'Если аналоговый вход…', title: 'Сравнить показание A0 или A1 с порогом' },
  condition: { palClass: 'cb-pal-if',     cbClass: 'cb-if',     palLabel: 'Если… то… иначе',   title: 'Выбрать проверку кнопки или аналогового входа внутри блока' },
  loop:      { palClass: 'cb-pal-for',    cbClass: 'cb-for',    palLabel: 'Повторить (раз)',               title: 'Повторить вложенные блоки несколько раз' },
};

let pressed = false;
let destination = blocks;
let selected = null;
let controller = null;
let dragPayload = null;
let lastSnappedId = null;
let snapClearTimer = 0;
let blockSeq = 1;

function nextBlockId() {
  return `mc_${Date.now().toString(36)}_${blockSeq++}`;
}

function status(message) {
  byId('status').textContent = message;
}

function source(container, key, label, meta) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.draggable = true;
  button.dataset.type = key;
  if (meta) {
    button.className = `cb-pal-btn ${meta.palClass}`;
    button.title = meta.title;
  }
  button.addEventListener('dragstart', (event) => {
    if (controller) {
      event.preventDefault();
      return;
    }
    if (container === 'blocks') {
      dragPayload = { source: 'palette', type: key };
      button.classList.add('cb-pal-dragging');
      document.body.classList.add('cb-drag-active');
      event.dataTransfer.setData('text/plain', `palette:${key}`);
    } else {
      event.dataTransfer.setData(container, key);
    }
    event.dataTransfer.effectAllowed = 'copy';
  });
  button.addEventListener('dragend', endBlockDrag);
  button.addEventListener('click', () => (container === 'parts' ? addPart(key) : addBlock(key)));
  byId(container).append(button);
}

const extraModules = {
  battery: { name: 'Батарейка · 2 × AA', pins: ['PLUS', 'MINUS'], art: '<rect x="12" y="10" width="56" height="44" rx="5" fill="#29343e"/><rect x="19" y="16" width="18" height="32" rx="3" fill="#dfa442"/><rect x="43" y="16" width="18" height="32" rx="3" fill="#dfa442"/><text x="23" y="30" font-size="14" fill="#29343e">+</text><text x="47" y="41" font-size="14" fill="#29343e">−</text>' },
  lightSensor: { name: 'Датчик освещённости', pins: ['VCC', 'GND', 'AO'], art: '<rect x="15" y="10" width="50" height="42" rx="4" fill="#247b61"/><circle cx="40" cy="30" r="14" fill="#e2b77b"/><path d="M32 20v20m8-20v20m8-20v20" stroke="#9f603a" stroke-width="3"/>' },
  potentiometer: { name: 'Потенциометр', pins: ['VCC', 'GND', 'SIG'], art: '<path d="M26 40v20m14-20v20m14-20v20" stroke="#9ba5ab" stroke-width="4"/><circle cx="40" cy="28" r="23" fill="#3380ad"/><circle cx="40" cy="28" r="15" fill="#d5dce0"/><path class="potentiometer-knob" d="M40 28V15" stroke="#344554" stroke-width="4"/>' },
  servo: { name: 'Сервопривод', pins: ['VCC', 'GND', 'PWM'], art: '<rect x="18" y="23" width="44" height="33" rx="4" fill="#3183c0"/><circle cx="40" cy="23" r="12" fill="#cbdce5"/><rect x="10" y="19" width="60" height="8" rx="4" fill="#e7edf1"/><circle cx="40" cy="23" r="3" fill="#687780"/>' },
};
const outputPins = ['d8', 'd9', 'd13'];
const outputStates = new Map();
const blockOutputPin = block => outputPins.includes(block.pin) ? block.pin : 'd13';
const boardPins = [['d13', 'D13'], ['d2', 'D2'], ['d8', 'D8'], ['d9', 'D9 · PWM'], ['a0', 'A0'], ['a1', 'A1'], ['scl', 'SCL'], ['sda', 'SDA'], ['vcc', '5V'], ['gnd', 'GND']];
function isSourcePin(id) { return boardPins.some(([pin]) => pin === id) || Boolean(byId(id)?.closest('.battery')); }
function pinOf(node, name) { return node.querySelector(`[data-pin-name="${name}"]`)?.id; }
function powerSource(node, plus, minus) {
  const positive = wires.get(pinOf(node, plus));
  const negative = wires.get(pinOf(node, minus));
  const source = byId(positive)?.closest('.battery');
  return Boolean(source && source === byId(negative)?.closest('.battery') && byId(positive)?.dataset.pinName === 'PLUS' && byId(negative)?.dataset.pinName === 'MINUS');
}
function batteryReady() { return [...parts.values()].some(node => node.dataset.type === 'led' && powerSource(node, 'anode', 'cathode')); }
function connected(node, signal, ground, source) {
  return wires.get(pinOf(node, signal)) === source && wires.get(pinOf(node, ground)) === 'gnd';
}
function readAnalog(pin) {
  const sources = [...parts.values()].filter(node => ['potentiometer', 'lightSensor'].includes(node.dataset.type) && modulePowered(node) && wires.get(pinOf(node, node.dataset.type === 'potentiometer' ? 'SIG' : 'AO')) === pin);
  if (sources.length !== 1) return null;
  const node = sources[0];
  const voltage = powerSource(node, 'VCC', 'GND') ? 3 : 5;
  return Math.round(Number(node.querySelector('.sim-range').value) / 100 * voltage / 5 * 1023);
}
function analogCondition(block) {
  const value = readAnalog(block.analogPin);
  if (value === null) return false;
  return ({'>': value > block.threshold, '<': value < block.threshold, '>=': value >= block.threshold, '<=': value <= block.threshold})[block.operator] || false;
}
function modulePowered(node) {
  return powerSource(node, 'VCC', 'GND') || connected(node, 'VCC', 'GND', 'vcc');
}
function updatePoweredModules(on) {
  for (const node of parts.values()) {
    const type = node.dataset.type;
    if (type === 'led' && powerSource(node, 'anode', 'cathode')) node.querySelector('.lamp')?.classList.toggle('on', on);
    const output = node.querySelector('.sim-output');
    if (!output) continue;
    if (type === 'battery' || type === 'uno') {
      output.textContent = on ? (type === 'battery' ? 'Питание: 3 В' : 'Питание: 5 В') : 'Питание выключено';
      continue;
    }
    if (type === 'potentiometer') {
      const angle = (Number(node.querySelector('.sim-range').value) - 50) * 2.7;
      node.querySelector('.potentiometer-knob')?.setAttribute('transform', `rotate(${angle} 40 28)`);
    }
    const powered = on && modulePowered(node);
    node.classList.toggle('powered', powered);
    if (!powered) { output.textContent = on ? 'Нет питания: подключи VCC и GND' : 'Симуляция остановлена'; continue; }
    const value = Number(node.querySelector('.sim-range').value);
    if (type === 'servo') {
      const valid = wires.get(pinOf(node, 'PWM')) === 'd9';
      output.textContent = valid ? `Угол: ${value}° · D9` : 'Подключи PWM к D9';
      if (valid) node.querySelector('.servo-arm').style.transform = `rotate(${value - 90}deg)`;
    } else {
      const analog = wires.get(pinOf(node, type === 'lightSensor' ? 'AO' : 'SIG'));
      const voltage = powerSource(node, 'VCC', 'GND') ? 3 : 5;
      output.textContent = `${value}% · ${(value / 100 * voltage).toFixed(2)} В · АЦП ${Math.round(value / 100 * voltage / 5 * 1023)}${['a0', 'a1'].includes(analog) ? ' → ' + analog.toUpperCase() : ' · подключи к A0/A1'}`;
    }
  }
}
function addSimulationControls(node, type) {
  if (!['uno', 'battery', 'servo', 'potentiometer', 'lightSensor'].includes(type)) return;
  if (['servo', 'potentiometer', 'lightSensor'].includes(type)) {
    const label = document.createElement('label');
    label.className = 'sim-control';
    label.textContent = {servo: 'Тест угла на D9', potentiometer: 'Положение ручки', lightSensor: 'Освещённость'}[type];
    const input = document.createElement('input');
    input.type = 'range'; input.className = 'sim-range'; input.min = 0;
    input.max = type === 'servo' ? 180 : 100; input.value = type === 'servo' ? 90 : 50;
    input.addEventListener('input', () => updatePoweredModules(Boolean(controller)));
    label.append(input); node.append(label);
    if (type === 'servo') {
      const dial = document.createElement('div'); dial.className = 'servo-dial';
      dial.innerHTML = '<div class="servo-arm"></div>'; node.append(dial);
    }
  }
  const output = document.createElement('output'); output.className = 'sim-output';
  output.textContent = 'Симуляция остановлена'; node.append(output);
}
let partSequence = 0;
let batteryRunning = false;
const moduleRows = { key: 24, led: 156 };

function placeAtDefault(type, node) {
  const extraIndex = Object.keys(extraModules).indexOf(type);
  const x = type === 'uno' ? 24 : extraIndex >= 0 ? 300 + (extraIndex % 2) * 180 : board.clientWidth - node.offsetWidth - 24;
  bounded(node, x, type === 'uno' ? 24 : extraIndex >= 0 ? 24 + Math.floor(extraIndex / 2) * 250 : moduleRows[type]);
}

function bounded(node, x, y) {
  node.style.left = Math.max(0, Math.min(x, board.clientWidth - node.offsetWidth)) + 'px';
  node.style.top = Math.max(0, Math.min(y, board.clientHeight - node.offsetHeight)) + 'px';
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let wireFrame = 0;
const wirePaths = new Map();
let hoveredWire = null;
let wireDrag = null;

function bindWireDrag(button) {
  let suppressClick = false;
  button.addEventListener('click', event => {
    if (suppressClick) { event.stopImmediatePropagation(); suppressClick = false; }
  });
  button.addEventListener('pointerdown', event => {
    if (controller || event.button !== 0 || !event.isPrimary || wireDrag) return;
    suppressClick = false;
    wireDrag = { source: button, pointerId: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, active: false, target: null };
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    const drag = wireDrag;
    if (!drag || drag.source !== button || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 4) return;
    drag.active = true;
    suppressClick = true;
    document.body.classList.add('wire-dragging');
    drag.target?.classList.remove('wire-target');
    const target = document.elementFromPoint(drag.x, drag.y)?.closest('[data-wire-pin]');
    drag.target = target && board.contains(target) && target !== button && isSourcePin(target.id) !== isSourcePin(button.id) ? target : null;
    drag.target?.classList.add('wire-target');
    drawWires();
  });
  function finish(event, cancelled = false) {
    const drag = wireDrag;
    if (!drag || drag.source !== button || (event && event.pointerId !== drag.pointerId)) return;
    wireDrag = null;
    drag.target?.classList.remove('wire-target');
    document.body.classList.remove('wire-dragging');
    if (button.hasPointerCapture(drag.pointerId)) button.releasePointerCapture(drag.pointerId);
    if (drag.active) {
      suppressClick = true;
      if (!cancelled && drag.target && !controller) {
        const source = isSourcePin(button.id) ? button : drag.target;
        const target = source === button ? drag.target : button;
        connect(source.id);
        connect(target.id);
      } else status('Соединение отменено. Отпусти провод на контакте другого компонента.');
    }
    drawWires();
  }
  button.addEventListener('pointerup', event => finish(event));
  button.addEventListener('pointercancel', event => finish(event, true));
  button.addEventListener('lostpointercapture', event => finish(event, true));
  button.addEventListener('keydown', event => { if (event.key === 'Escape') finish(null, true); });
  window.addEventListener('blur', () => finish(null, true));
}


function drawWires(time = performance.now()) {
  cancelAnimationFrame(wireFrame);
  const width = board.clientWidth;
  const height = board.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const box = canvas.getBoundingClientRect();
  let animate = false;
  wirePaths.clear();
  for (const [modulePin, pin] of wires) {
    const fromEl = byId(pin);
    const toEl = byId(modulePin);
    if (!fromEl || !toEl) continue;
    const from = fromEl.getBoundingClientRect();
    const to = toEl.getBoundingClientRect();
    const x1 = from.right - box.left;
    const x2 = to.left - box.left;
    const y1 = from.top + from.height / 2 - box.top;
    const y2 = to.top + to.height / 2 - box.top;
    const bend = Math.max(28, Math.abs(x2 - x1) / 2);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + bend, y1, x2 - bend, y2, x2, y2);
    const hitPath = new Path2D();
    hitPath.moveTo(x1, y1);
    hitPath.bezierCurveTo(x1 + bend, y1, x2 - bend, y2, x2, y2);
    wirePaths.set(modulePin, hitPath);
    ctx.lineWidth = hoveredWire === modulePin && !controller ? 6 : 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = { battery_PLUS: '#df5249', battery_MINUS: '#394653', d13: '#b86b16', d2: '#008575', gnd: '#718096', d8: '#8055ba', vcc: '#df5249', d9: '#c48620', a0: '#198d99', a1: '#198d99', scl: '#5575ba', sda: '#a44ba0' }[pin.split('__')[0]] || '#718096';
    ctx.stroke();
    const live = controller && (
      (batteryRunning && pin.startsWith('battery_')) ||
      (outputStates.get(pin) && byId(modulePin)?.closest('.led')?.querySelector('.lamp')?.classList.contains('on')) ||
      (pin === 'd2' && pressed)
    );
    if (live) {
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 13]);
      ctx.lineDashOffset = reducedMotion.matches ? 0 : -time / 35;
      ctx.stroke();
      ctx.restore();
      animate = true;
    }
  }
  if (wireDrag?.active) {
    const drag = wireDrag;
    const from = drag.source.getBoundingClientRect();
    const fromBoard = isSourcePin(drag.source.id);
    const target = drag.target?.getBoundingClientRect();
    const x1 = (fromBoard ? from.right : from.left) - box.left;
    const y1 = from.top + from.height / 2 - box.top;
    const x2 = (target ? (fromBoard ? target.left : target.right) : drag.x) - box.left;
    const y2 = (target ? target.top + target.height / 2 : drag.y) - box.top;
    const bend = Math.max(35, Math.abs(x2 - x1) / 2) * (fromBoard ? 1 : -1);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + bend, y1, x2 - bend, y2, x2, y2);
    ctx.strokeStyle = drag.target ? '#078b78' : '#0284c7';
    ctx.lineWidth = 3;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 7;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash([5, 10]);
    ctx.lineDashOffset = reducedMotion.matches ? 0 : -time / 30;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    animate = true;
  }
  if (animate && !reducedMotion.matches) wireFrame = requestAnimationFrame(drawWires);
}

function light(on, pin) {
  if (pin) outputStates.set(pin, on);
  else outputStates.clear();
  for (const node of parts.values()) {
    if (node.dataset.type !== 'led') continue;
    const connected = outputStates.get(wires.get(pinOf(node, 'anode'))) && wires.get(pinOf(node, 'cathode')) === 'gnd';
    node.querySelector('.lamp')?.classList.toggle('on', Boolean(connected) || (Boolean(controller) && powerSource(node, 'anode', 'cathode')));
  }
  drawWires();
}

function connect(pin) {
  if (controller) return;
  if (isSourcePin(pin)) {
    if (selected) byId(selected).setAttribute('aria-pressed', 'false');
    selected = pin;
    byId(pin).setAttribute('aria-pressed', 'true');
    status('Теперь выбери контакт модуля.');
    return;
  }
  if (!selected) {
    if (wires.delete(pin)) {
      scheduleCircuitSave();
      drawWires();
      status('Провод снят.');
    } else status('Сначала выбери контакт платы.');
    return;
  }
  wires.set(pin, selected);
  scheduleCircuitSave();
  byId(selected).setAttribute('aria-pressed', 'false');
  selected = null;
  drawWires();
  status(batteryReady() ? 'Питание подключено. Нажми «Запустить» — светодиод загорится без программы.' : ready() ? 'Схема готова. Добавь блоки и запусти программу.' : 'Для светодиода соедини D13 с анодом, GND с катодом.');
}

function addPart(type, x, y, restoredId) {
  if (controller) return;
  if (type === 'uno' && parts.has('uno')) { status('На схеме уже есть Uno.'); return; }
  const instance = restoredId || (parts.has(type) ? type + '__' + (++partSequence) : type);
  const suffix = instance.slice(type.length);
  partSequence = Math.max(partSequence, Number(suffix.slice(2)) || 0);
  const node = document.createElement('div');
  node.className = 'node ' + type;
  node.dataset.type = type;
  const heading = document.createElement('strong');
  heading.textContent = extraModules[type]?.name || { uno: 'Плата Uno', led: 'Светодиод', key: 'Кнопка вызова' }[type];
  node.append(heading);
  if (type === 'led') {
    const lamp = document.createElement('span');
    lamp.id = 'lamp' + suffix;
    lamp.className = 'lamp';
    heading.prepend(lamp);
  }
  if (extraModules[type]) {
    node.insertAdjacentHTML('beforeend', `<svg class="part-art" viewBox="0 0 80 64" aria-hidden="true">${extraModules[type].art}</svg><small class="module-note">${type === 'battery' ? '3 В · питание модулей' : 'Интерактивная симуляция'}</small>`);
  }
  const contacts = extraModules[type] ? extraModules[type].pins.map(pin => [type + '_' + pin, pin]) : type === 'uno'
    ? boardPins
    : type === 'key'
        ? [['signal', 'SIG'], ['ground', 'GND кнопки']]
        : [['anode', '+ Анод'], ['cathode', '− Катод']];
  for (const [basePin, label] of contacts) {
    const pin = basePin + suffix;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = pin;
    button.textContent = basePin === 'battery_PLUS' ? '+ 3 В' : basePin === 'battery_MINUS' ? '− Минус' : label;
    button.dataset.wirePin = pin;
    button.dataset.pinName = extraModules[type] ? basePin.slice(type.length + 1) : basePin;
    bindWireDrag(button);
    button.addEventListener('click', () => connect(pin));
    node.append(button);
  }
  const remove = document.createElement('button');
  remove.className = 'remove-part';
  remove.textContent = '×';
  remove.title = 'Удалить компонент';
  remove.setAttribute('aria-label', 'Удалить ' + heading.textContent);
  remove.addEventListener('pointerdown', event => event.stopPropagation());
  remove.addEventListener('click', () => {
    if (controller) return status('Останови симуляцию перед удалением.');
    const ids = new Set([...node.querySelectorAll('[data-wire-pin]')].map(pin => pin.id));
    for (const [target, source] of wires) if (ids.has(target) || ids.has(source)) wires.delete(target);
    if (ids.has(selected)) selected = null;
    node.remove();
    parts.delete(instance);
    drawWires();
    status('Компонент и его провода удалены.');
  });
  node.append(remove);
  addSimulationControls(node, type);
  if (type === 'key') {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = 'Удерживать';
    key.className = 'push';
    const set = (value) => {
      node.dataset.pressed = String(value);
      pressed = [...parts.values()].some(part => part.dataset.type === 'key' && part.dataset.pressed === 'true' && connected(part, 'signal', 'ground', 'd2'));
      drawWires();
      key.setAttribute('aria-pressed', String(value));
    };
    key.onpointerdown = (event) => {
      key.setPointerCapture(event.pointerId);
      set(true);
    };
    key.onlostpointercapture = () => set(false);
    key.onkeydown = (event) => {
      if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); set(true); }
    };
    key.onkeyup = key.onblur = () => set(false);
    node.append(key);
  }
  heading.addEventListener('pointerdown', (event) => {
    node.classList.add('moving');
    heading.setPointerCapture(event.pointerId);
    const startX = event.clientX - node.offsetLeft;
    const startY = event.clientY - node.offsetTop;
    heading.onpointermove = (move) => {
      node.dataset.positioned = 'true';
      bounded(node, move.clientX - startX, move.clientY - startY);
      drawWires();
    };
  });
  heading.addEventListener('lostpointercapture', () => { heading.onpointermove = null; node.classList.remove('moving'); });
  board.append(node);
  parts.set(instance, node);
  if (x === undefined || y === undefined) {
    placeAtDefault(type, node);
    if (suffix) { bounded(node, node.offsetLeft - 30 * (partSequence % 4), node.offsetTop + 35 * (partSequence % 5)); node.dataset.positioned = 'true'; }
  } else {
    node.dataset.positioned = 'true';
    bounded(node, x, y);
  }
  status(extraModules[type] ? extraModules[type].name + ': выбери контакт платы, затем контакт модуля. Симуляция модуля пока недоступна.' : 'Выбери контакт платы, затем контакт модуля.');
}

// --- Code-Blocks Tree Helpers ---
function findBlockLocation(list, blockId, parentBlock = null, parentList = null) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.id === blockId) {
      return { list, index: i, block: b, parentBlock, parentList };
    }
    if (Array.isArray(b.body)) {
      const foundBody = findBlockLocation(b.body, blockId, b, list);
      if (foundBody) return foundBody;
    }
    if (Array.isArray(b.other)) {
      const foundOther = findBlockLocation(b.other, blockId, b, list);
      if (foundOther) return foundOther;
    }
  }
  return null;
}

function isBlockDescendant(containerBlock, searchId) {
  if (!containerBlock || !searchId) return false;
  if (containerBlock.id === searchId) return true;
  return (containerBlock.body || []).some((ch) => isBlockDescendant(ch, searchId)) ||
         (containerBlock.other || []).some((ch) => isBlockDescendant(ch, searchId));
}

function listExistsInTree(list, targetList) {
  if (list === targetList) return true;
  return list.some((b) =>
    (Array.isArray(b.body) && listExistsInTree(b.body, targetList)) ||
    (Array.isArray(b.other) && listExistsInTree(b.other, targetList))
  );
}

function describeTargetList(list, targetList) {
  if (list === targetList) return 'основу программы';
  for (const b of list) {
    if (b.body === targetList) return ['condition', 'analog'].includes(b.type) ? 'ветку «То»' : 'тело цикла «Повторить»';
    if (b.other === targetList) return 'ветку «Иначе»';
    if (Array.isArray(b.body)) {
      const sub = describeTargetList(b.body, targetList);
      if (sub) return sub;
    }
    if (Array.isArray(b.other)) {
      const sub = describeTargetList(b.other, targetList);
      if (sub) return sub;
    }
  }
  return null;
}

function createBlock(type) {
  return {
    id: nextBlockId(),
    type,
    pin: 'd13',
    analogPin: 'a0', operator: '>', threshold: 512,
    ms: 200,
    times: 3,
    body: [],
    other: [],
    row: null,
  };
}

function addBlock(type, index, list) {
  if (controller || !Object.hasOwn(blockMeta, type)) return;
  if (!listExistsInTree(blocks, destination)) destination = blocks;
  const targetList = list || destination;
  const insertAt = typeof index === 'number' ? index : targetList.length;
  const block = createBlock(type);
  if (type === 'wait' && targetList === blocks && blocks.length === 0) block.ms = 500;
  targetList.splice(insertAt, 0, block);
  if (!list && (['condition', 'analog', 'loop'].includes(type))) {
    destination = block.body;
  }
  lastSnappedId = block.id;
  renderProgram();
}

function moveBlock(blockId, dir) {
  if (controller) return;
  const loc = findBlockLocation(blocks, blockId);
  if (!loc) return;
  const nextIdx = loc.index + dir;
  if (nextIdx < 0 || nextIdx >= loc.list.length) return;
  const [item] = loc.list.splice(loc.index, 1);
  loc.list.splice(nextIdx, 0, item);
  lastSnappedId = item.id;
  renderProgram();
}

function nestBlock(blockId) {
  if (controller) return;
  const loc = findBlockLocation(blocks, blockId);
  if (!loc || loc.index === 0) return;
  const prev = loc.list[loc.index - 1];
  if (!prev || !['condition', 'analog', 'loop'].includes(prev.type)) return;
  if (isBlockDescendant(loc.block, prev.id)) return;
  const [item] = loc.list.splice(loc.index, 1);
  prev.body.push(item);
  lastSnappedId = item.id;
  renderProgram();
}

function unnestBlock(blockId) {
  if (controller) return;
  const loc = findBlockLocation(blocks, blockId);
  if (!loc || !loc.parentBlock || !loc.parentList) return;
  const parentIdx = loc.parentList.indexOf(loc.parentBlock);
  if (parentIdx === -1) return;
  const [item] = loc.list.splice(loc.index, 1);
  loc.parentList.splice(parentIdx + 1, 0, item);
  lastSnappedId = item.id;
  renderProgram();
}

function deleteBlock(blockId) {
  if (controller) return;
  const loc = findBlockLocation(blocks, blockId);
  if (!loc) return;
  loc.list.splice(loc.index, 1);
  if (!listExistsInTree(blocks, destination)) {
    destination = blocks;
  }
  renderProgram();
}

function setInsertDestination(targetList) {
  if (controller) return;
  destination = listExistsInTree(blocks, targetList) ? targetList : blocks;
  renderProgram();
}

function previewCode() {
  saveProgram();
  const repeating = byId('repeat').checked;
  function compile(list, indent) {
    return list.flatMap((b) => {
      if (['condition', 'analog'].includes(b.type)) {
        return [
          `${indent}if (${b.type === 'analog' ? `analogRead(${b.analogPin.toUpperCase()}) ${b.operator} ${b.threshold}` : 'digitalRead(2) == LOW'}) {`,
          ...compile(b.body, `${indent}  `),
          `${indent}} else {`,
          ...compile(b.other, `${indent}  `),
          `${indent}}`,
        ];
      }
      if (b.type === 'loop') {
        return [
          `${indent}for (int i = 0; i < ${b.times}; i++) {`,
          ...compile(b.body, `${indent}  `),
          `${indent}}`,
        ];
      }
      if (b.type === 'wait') return [`${indent}delay(${b.ms});`];
      return [`${indent}digitalWrite(${blockOutputPin(b).slice(1)}, ${b.type === 'high' ? 'HIGH' : 'LOW'});`];
    });
  }

  const instructions = compile(blocks, '  ');
  const usedOutputs = new Set();
  let usesButton = false;
  function collectPins(list) {
    for (const block of list) {
      if (['high', 'low'].includes(block.type)) usedOutputs.add(blockOutputPin(block).slice(1));
      if (block.type === 'condition') usesButton = true;
      collectPins(block.body || []); collectPins(block.other || []);
    }
  }
  collectPins(blocks);
  const setup = [
    'void setup() {',
    ...[...usedOutputs].map(pin => `  pinMode(${pin}, OUTPUT);`),
    ...(usesButton ? ['  pinMode(2, INPUT_PULLUP);'] : []),
  ];
  const codeText = [
    ...setup,
    ...(repeating ? [] : instructions),
    '}',
    '',
    'void loop() {',
    ...(repeating ? instructions : []),
    '}',
  ].join('\n');

  byId('code').textContent = codeText;
  const hatSig = byId('cbHatSig');
  if (hatSig) hatSig.textContent = repeating ? 'void loop()' : 'void setup()';
  const badge = byId('cbPreviewBadge');
  if (badge) badge.textContent = repeating ? 'Цикл void loop()' : 'Разово void setup()';
}

function updateTargetUI() {
  if (!listExistsInTree(blocks, destination)) destination = blocks;
  const isRoot = destination === blocks;
  const rootBtn = byId('root-list');
  if (rootBtn) {
    rootBtn.classList.toggle('active', isRoot);
    rootBtn.textContent = isRoot ? '🎯 Корень' : '+ В корень';
    rootBtn.disabled = Boolean(controller);
  }
  const clearBtn = byId('btnClearProgram');
  if (clearBtn) clearBtn.disabled = Boolean(controller) || blocks.length === 0;

  const ind = byId('cbTargetIndicator');
  if (ind) {
    if (isRoot) {
      ind.textContent = '🎯 Вставка: в основу программы';
    } else {
      const desc = describeTargetList(blocks, destination) || 'ветку блока';
      ind.innerHTML = '';
      ind.append(`🎯 Вставка: в ${desc} `);
      const resetLink = document.createElement('a');
      resetLink.href = '#';
      resetLink.textContent = '(в корень)';
      resetLink.onclick = (e) => {
        e.preventDefault();
        setInsertDestination(blocks);
      };
      ind.append(resetLink);
    }
  }
}

function createEmptySlot(targetList, isRoot) {
  const slot = document.createElement('div');
  const isTarget = destination === targetList;
  slot.className = 'cb-empty-slot' + (isTarget ? ' is-target' : '');
  if (isRoot) {
    slot.textContent = '👋 Холст пуст — перетащите блок из палитры слева или нажмите на него';
  } else {
    slot.textContent = isTarget
      ? '🎯 Сюда вставятся новые блоки (нажмите блок слева или перетащите сюда)'
      : 'Нажмите сюда, чтобы вставлять блоки внутрь, или перетащите блок';
  }
  slot.addEventListener('click', (e) => {
    e.stopPropagation();
    setInsertDestination(targetList);
  });
  return slot;
}

function buildCtrlBtn(symbol, title, onClick, disabled, extraCls = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `cb-ctrl-btn ${extraCls}`.trim();
  btn.textContent = symbol;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.disabled = Boolean(disabled);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function buildBranchTargetPill(targetList, activeText, inactiveText, title) {
  const isTarget = destination === targetList;
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = `cb-target-pill ${isTarget ? 'active' : ''}`.trim();
  pill.textContent = isTarget ? activeText : inactiveText;
  pill.title = title;
  pill.disabled = Boolean(controller);
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    setInsertDestination(targetList);
  });
  return pill;
}

function attachBranchDropHandlers(wrapEl, list, parentBlockId) {
  wrapEl.addEventListener('dragover', (e) => {
    if (controller || !dragPayload) return;
    if (dragPayload.source === 'existing') {
      if (dragPayload.blockId === parentBlockId) return;
      const src = findBlockLocation(blocks, dragPayload.blockId);
      if (src && parentBlockId && isBlockDescendant(src.block, parentBlockId)) return;
    }
    e.preventDefault();
    e.stopPropagation();
    clearCbDragHighlights();
    wrapEl.classList.add('drag-over-inside');
    const slot = wrapEl.querySelector(':scope > .cb-branch-list > .cb-empty-slot, :scope > .cb-empty-slot');
    if (slot) slot.classList.add('drag-over-inside');
    e.dataTransfer.dropEffect = dragPayload.source === 'existing' ? 'move' : 'copy';
  });

  wrapEl.addEventListener('drop', (e) => {
    if (controller || !dragPayload) return;
    e.preventDefault();
    e.stopPropagation();
    handleDropIntoList(list, list.length, parentBlockId);
  });
}

function isDropBeforeBlock(e, rowEl) {
  if (e.target && e.target.closest('.cb-c-footer')) return false;
  const head = rowEl.querySelector(':scope > .cb-block-head') || rowEl;
  const rect = head.getBoundingClientRect();
  return (e.clientY - rect.top) < rect.height * 0.45;
}

function handleDropIntoList(destList, destIndex, destParentBlockId = null) {
  const payload = dragPayload;
  if (!payload || controller) return;
  clearCbDragHighlights();

  if (payload.source === 'palette') {
    const blockType = payload.type;
    endBlockDrag();
    addBlock(blockType, destIndex, destList);
    return;
  }

  if (payload.source === 'existing') {
    const srcLoc = findBlockLocation(blocks, payload.blockId);
    if (!srcLoc) {
      endBlockDrag();
      return;
    }
    if (destParentBlockId && isBlockDescendant(srcLoc.block, destParentBlockId)) {
      status('Нельзя вложить блок внутрь самого себя.');
      endBlockDrag();
      return;
    }
    const [moving] = srcLoc.list.splice(srcLoc.index, 1);
    let finalIdx = destIndex;
    if (srcLoc.list === destList && srcLoc.index < destIndex) {
      finalIdx -= 1;
    }
    finalIdx = Math.max(0, Math.min(finalIdx, destList.length));
    destList.splice(finalIdx, 0, moving);
    lastSnappedId = moving.id;
    endBlockDrag();
    renderProgram();
  }
}

// Explicit insertion targets remain stable while the pointer moves between blocks.
function createInsertionZone(list, index, parentBlock) {
  const zone = document.createElement('li');
  zone.className = 'cb-insertion-zone';
  zone.textContent = 'Вставить блок сюда';
  function acceptsDrop() {
    if (controller || !dragPayload) return false;
    if (dragPayload.source === 'existing' && parentBlock) {
      const source = findBlockLocation(blocks, dragPayload.blockId);
      if (source && isBlockDescendant(source.block, parentBlock.id)) return false;
    }
    return true;
  }
  zone.addEventListener('dragover', event => {
    if (!acceptsDrop()) return;
    event.preventDefault();
    event.stopPropagation();
    clearCbDragHighlights();
    zone.classList.add('drag-over-insert');
    event.dataTransfer.dropEffect = dragPayload.source === 'existing' ? 'move' : 'copy';
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over-insert'));
  zone.addEventListener('drop', event => {
    if (!acceptsDrop()) return;
    event.preventDefault();
    event.stopPropagation();
    handleDropIntoList(list, index, parentBlock?.id || null);
  });
  return zone;
}

function drawList(container, list, parentBlock = null) {
  container.blockList = list;
  const isRoot = parentBlock === null;

  if (list.length === 0) {
    container.append(createEmptySlot(list, isRoot));
    return;
  }

  list.forEach((block, index) => {
    container.append(createInsertionZone(list, index, parentBlock));
    const meta = blockMeta[block.type];
    const isSnapped = block.id === lastSnappedId;
    const row = document.createElement('li');
    row.className = `cb-block ${meta.cbClass}${isSnapped ? ' cb-just-added' : ''}`;
    row.dataset.blockId = block.id;
    row.dataset.type = block.type;
    row.draggable = false;
    block.row = row;

    row.addEventListener('dragstart', (e) => {
      if (controller) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      dragPayload = { source: 'existing', blockId: block.id };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', `block:${block.id}`);
      setTimeout(() => {
        if (dragPayload?.blockId === block.id) {
          row.classList.add('cb-is-dragging');
          document.body.classList.add('cb-drag-active');
        }
      }, 0);
    });

    row.addEventListener('dragend', () => {
      row.draggable = false;
      endBlockDrag();
    });

    row.addEventListener('dragover', (e) => {
      if (controller || !dragPayload) return;
      if (dragPayload.source === 'existing' && dragPayload.blockId === block.id) return;
      if (dragPayload.source === 'existing') {
        const src = findBlockLocation(blocks, dragPayload.blockId);
        if (src && parentBlock && isBlockDescendant(src.block, parentBlock.id)) return;
      }
      e.preventDefault();
      e.stopPropagation();
      const before = isDropBeforeBlock(e, row);
      clearCbDragHighlights();
      row.classList.add(before ? 'drag-over-top' : 'drag-over-bottom');
      e.dataTransfer.dropEffect = dragPayload.source === 'existing' ? 'move' : 'copy';
    });

    row.addEventListener('drop', (e) => {
      if (controller || !dragPayload) return;
      if (dragPayload.source === 'existing' && dragPayload.blockId === block.id) return;
      e.preventDefault();
      e.stopPropagation();
      const before = isDropBeforeBlock(e, row);
      const destIdx = before ? index : index + 1;
      handleDropIntoList(list, destIdx, parentBlock?.id || null);
    });

    const head = document.createElement('div');
    head.className = 'cb-block-head';
    head.addEventListener('mousedown', (e) => {
      if (controller) return;
      const interactive = e.target && e.target.closest('input, select, button, a');
      row.draggable = !interactive;
    });

    const slots = document.createElement('div');
    slots.className = 'cb-block-slots';

    const grip = document.createElement('span');
    grip.className = 'cb-grip';
    grip.title = 'Перетащить блок';
    grip.textContent = '⋮⋮';
    grip.addEventListener('mousedown', () => {
      if (!controller) row.draggable = true;
    });
    slots.append(grip);

    if (['high', 'low'].includes(block.type)) {
      const select = document.createElement('select');
      select.className = 'cb-input pin-select';
      select.setAttribute('aria-label', 'Выходной пин');
      select.title = 'D2 зарезервирован для кнопки';
      for (const pin of outputPins) {
        const option = document.createElement('option'); option.value = pin; option.textContent = pin.toUpperCase(); select.append(option);
      }
      select.value = blockOutputPin(block);
      select.disabled = Boolean(controller);
      select.addEventListener('change', () => { block.pin = select.value; previewCode(); });
      slots.append(block.type === 'high' ? '💡 включить' : '🔌 выключить', select);
    } else if (block.type === 'wait' || block.type === 'loop') {
      const field = block.type === 'wait' ? 'ms' : 'times';
      const numInput = document.createElement('input');
      numInput.type = 'number';
      numInput.className = `cb-input${field === 'times' ? ' xs' : ''}`;
      numInput.min = 1;
      numInput.max = field === 'ms' ? 10000 : 20;
      numInput.value = block[field];
      numInput.disabled = Boolean(controller);
      numInput.addEventListener('mousedown', (e) => e.stopPropagation());
      numInput.addEventListener('input', () => {
        const val = parseInt(numInput.value, 10);
        if (!Number.isNaN(val)) {
          block[field] = Math.max(1, Math.min(Number(numInput.max), val));
          previewCode();
        }
      });
      numInput.addEventListener('change', () => {
        block[field] = Math.max(1, Math.min(Number(numInput.max), Math.round(numInput.valueAsNumber || 1)));
        numInput.value = block[field];
        previewCode();
      });

      if (block.type === 'wait') {
        slots.append('⏱ ждать', numInput, 'мс');
      } else {
        slots.append(
          'повторять',
          numInput,
          'раз',
          buildBranchTargetPill(block.body, '🎯 В цикле', '+ Внутрь', 'Вставлять новые блоки внутрь цикла')
        );
      }
    } else if (['condition', 'analog'].includes(block.type)) {
      const hex = document.createElement('span');
      hex.className = 'cb-hex-cond';
      const conditionKind = document.createElement('select');
      conditionKind.className = 'cb-input condition-kind';
      conditionKind.setAttribute('aria-label', 'Что проверять в условии');
      for (const [value, label] of [['condition', 'Кнопка D2 нажата'], ['analog', 'Аналоговый вход']]) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; conditionKind.append(option);
      }
      conditionKind.value = block.type;
      conditionKind.disabled = Boolean(controller);
      conditionKind.addEventListener('change', () => {
        block.type = conditionKind.value;
        renderProgram();
      });
      hex.append(conditionKind);
      if (block.type === 'analog') {
        const pin = document.createElement('select');
        for (const value of ['a0', 'a1']) { const option = document.createElement('option'); option.value = value; option.textContent = value.toUpperCase(); pin.append(option); }
        pin.value = block.analogPin;
        const operator = document.createElement('select');
        for (const value of ['>', '<', '>=', '<=']) { const option = document.createElement('option'); option.value = value; option.textContent = value; operator.append(option); }
        operator.value = block.operator;
        const threshold = document.createElement('input'); threshold.type = 'number'; threshold.min = 0; threshold.max = 1023; threshold.value = block.threshold;
        for (const [control, label] of [[pin, 'Аналоговый вход'], [operator, 'Сравнение'], [threshold, 'Порог АЦП']]) {
          control.className = 'cb-input'; control.disabled = Boolean(controller); control.setAttribute('aria-label', label);
        }
        pin.onchange = () => { block.analogPin = pin.value; previewCode(); };
        operator.onchange = () => { block.operator = operator.value; previewCode(); };
        threshold.onchange = () => { block.threshold = Math.max(0, Math.min(1023, Math.round(threshold.valueAsNumber || 0))); threshold.value = block.threshold; previewCode(); };
        hex.append(pin, operator, threshold);
      }
      slots.append(
        'если',
        hex,
        ', то',
        buildBranchTargetPill(block.body, '🎯 То', '+ Внутрь', 'Вставлять новые блоки в ветку «То»')
      );
    } else {
      const textSpan = document.createElement('span');
      textSpan.textContent = meta.palLabel;
      slots.append(textSpan);
    }

    const controls = document.createElement('div');
    controls.className = 'cb-controls';

    const prev = index > 0 ? list[index - 1] : null;
    const canNest = Boolean(prev && (['condition', 'analog', 'loop'].includes(prev.type)));
    const canUnnest = Boolean(parentBlock);

    if (index > 0) {
      controls.append(buildCtrlBtn('↑', 'Поднять выше', () => moveBlock(block.id, -1), controller));
    }
    if (index < list.length - 1) {
      controls.append(buildCtrlBtn('↓', 'Опустить ниже', () => moveBlock(block.id, 1), controller));
    }
    if (canNest) {
      controls.append(buildCtrlBtn('↳', 'Вложить внутрь цикла/условия', () => nestBlock(block.id), controller));
    }
    if (canUnnest) {
      controls.append(buildCtrlBtn('↰', 'Вынести на уровень выше', () => unnestBlock(block.id), controller));
    }
    controls.append(buildCtrlBtn('✕', 'Удалить блок', () => deleteBlock(block.id), controller, 'del'));

    head.append(slots, controls);
    row.append(head);

    if (block.type === 'loop') {
      const wrap = document.createElement('div');
      wrap.className = 'cb-c-wrap';
      const innerList = document.createElement('ol');
      innerList.className = 'cb-branch-list';
      drawList(innerList, block.body, block);
      wrap.append(innerList);
      attachBranchDropHandlers(wrap, block.body, block.id);

      const footer = document.createElement('div');
      footer.className = 'cb-c-footer';
      footer.title = 'Конец тела цикла';
      footer.textContent = '↩';
      row.append(wrap, footer);
    } else if (['condition', 'analog'].includes(block.type)) {
      const thenWrap = document.createElement('div');
      thenWrap.className = 'cb-c-wrap';
      const thenList = document.createElement('ol');
      thenList.className = 'cb-branch-list';
      drawList(thenList, block.body, block);
      thenWrap.append(thenList);
      attachBranchDropHandlers(thenWrap, block.body, block.id);

      const elseHead = document.createElement('div');
      elseHead.className = 'cb-else-head';
      const elseLabel = document.createElement('span');
      elseLabel.textContent = 'иначе';
      elseHead.append(
        elseLabel,
        buildBranchTargetPill(block.other, '🎯 Иначе', '+ В Иначе', 'Вставлять новые блоки в ветку «Иначе»')
      );
      elseHead.addEventListener('dragover', (e) => {
        if (controller || !dragPayload) return;
        if (dragPayload.source === 'existing') {
          const src = findBlockLocation(blocks, dragPayload.blockId);
          if (src && isBlockDescendant(src.block, block.id)) return;
        }
        e.preventDefault();
        e.stopPropagation();
        clearCbDragHighlights();
        elseWrap.classList.add('drag-over-inside');
      });
      elseHead.addEventListener('drop', (e) => {
        if (controller || !dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        handleDropIntoList(block.other, block.other.length, block.id);
      });

      const elseWrap = document.createElement('div');
      elseWrap.className = 'cb-c-wrap';
      const elseList = document.createElement('ol');
      elseList.className = 'cb-branch-list';
      drawList(elseList, block.other, block);
      elseWrap.append(elseList);
      attachBranchDropHandlers(elseWrap, block.other, block.id);

      const footer = document.createElement('div');
      footer.className = 'cb-c-footer';
      footer.title = 'Конец условия «если»';
      row.append(thenWrap, elseHead, elseWrap, footer);
    }

    container.append(row);
  });
  container.append(createInsertionZone(list, list.length, parentBlock));
}

function renderProgram() {
  program.replaceChildren();
  drawList(program, blocks, null);
  updateTargetUI();
  previewCode();

  if (lastSnappedId) {
    clearTimeout(snapClearTimer);
    snapClearTimer = setTimeout(() => {
      document.querySelectorAll('.cb-just-added').forEach((el) => el.classList.remove('cb-just-added'));
      lastSnappedId = null;
    }, 420);
  }
}

// --- Drag Highlights & Root Drop Handling ---
board.addEventListener('dragover', (event) => event.preventDefault());
board.addEventListener('drop', (event) => {
  event.preventDefault();
  const type = event.dataTransfer.getData('parts');
  if (!['uno', 'led', 'key', ...Object.keys(extraModules)].includes(type)) return;
  const bounds = board.getBoundingClientRect();
  addPart(type, event.clientX - bounds.left, event.clientY - bounds.top);
});

function clearCbDragHighlights() {
  document.querySelectorAll('.drag-over-insert').forEach(el => el.classList.remove('drag-over-insert'));
  document.querySelectorAll('.cb-block.drag-over-top, .cb-block.drag-over-bottom').forEach((el) => {
    el.classList.remove('drag-over-top', 'drag-over-bottom');
  });
  document.querySelectorAll('.cb-c-wrap.drag-over-inside, .cb-list.drag-over-inside, .cb-empty-slot.drag-over-inside').forEach((el) => {
    el.classList.remove('drag-over-inside');
  });
}

function endBlockDrag() {
  document.body.classList.remove('cb-drag-active');
  document.querySelectorAll('.cb-pal-dragging').forEach((el) => el.classList.remove('cb-pal-dragging'));
  document.querySelectorAll('.cb-is-dragging').forEach((el) => {
    el.classList.remove('cb-is-dragging');
    el.draggable = false;
  });
  dragPayload = null;
  clearCbDragHighlights();
}

program.addEventListener('dragover', (e) => {
  if (controller || !dragPayload) return;
  e.preventDefault();
  clearCbDragHighlights();
  program.classList.add('drag-over-inside');
  const rootSlot = program.querySelector(':scope > .cb-empty-slot');
  if (rootSlot) rootSlot.classList.add('drag-over-inside');
  e.dataTransfer.dropEffect = dragPayload.source === 'existing' ? 'move' : 'copy';
});

program.addEventListener('dragleave', (e) => {
  if (!program.contains(e.relatedTarget)) {
    clearCbDragHighlights();
  }
});

program.addEventListener('drop', (e) => {
  if (controller || !dragPayload) return;
  e.preventDefault();
  handleDropIntoList(blocks, blocks.length, null);
});

// --- Simulation ---
function ready() {
  return [...parts.values()].some(node => node.dataset.type === 'led' && wires.get(pinOf(node, 'anode')) === 'd13' && wires.get(pinOf(node, 'cathode')) === 'gnd');
}

function pause(ms, signal) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

byId('run').addEventListener('click', async () => {
  if (controller) return;
  if (!parts.size) return status('Добавь компоненты на схему.');
  const repeating = byId('repeat').checked;
  if (blocks.length && !parts.has('uno')) return status('Для выполнения блоков добавь Uno. Без программы можно включить питание от батарейки.');

  controller = new AbortController();
  const { signal } = controller;
  let failure = null;
  try {
    byId('run').disabled = byId('reset').disabled = byId('repeat').disabled = true;
    byId('stop').disabled = false;
    renderProgram();
    batteryRunning = true;
    updatePoweredModules(true);
    drawWires();
    status('Симуляция запущена.');


  async function execute(list) {
    for (const block of list) {
      if (signal.aborted) break;
      block.row?.classList.add('active');
      if (block.type === 'wait') await pause(block.ms, signal);
      else if (block.type === 'analog') await execute(analogCondition(block) ? block.body : block.other);
      else if (block.type === 'condition') await execute([...parts.values()].some(node => node.dataset.type === 'key' && node.dataset.pressed === 'true' && connected(node, 'signal', 'ground', 'd2')) ? block.body : block.other);
      else if (block.type === 'loop') {
        for (let i = 0; i < block.times && !signal.aborted; i++) {
          await execute(block.body);
          if (!signal.aborted) await pause(1, signal);
        }

      } else {
        light(block.type === 'high', blockOutputPin(block));
      }
      block.row?.classList.remove('active');
    }
  }

  if (!blocks.length) await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  do {
    await execute(blocks);
    if (repeating && !signal.aborted) await pause(16, signal);
  } while (repeating && !signal.aborted);

  } catch (error) {
    failure = error;
  } finally {
  batteryRunning = false;
  controller = null;
  updatePoweredModules(false);
  light(false);
  drawWires();
  byId('run').disabled = byId('reset').disabled = byId('repeat').disabled = false;
  byId('stop').disabled = true;
  renderProgram();
  document.querySelectorAll('.cb-block.active').forEach(row => row.classList.remove('active'));
  status(failure ? 'Ошибка симуляции: ' + failure.message : signal.aborted ? 'Симуляция остановлена.' : 'Программа завершена.');
  }
});

byId('stop').addEventListener('click', () => controller?.abort());
byId('repeat').addEventListener('change', previewCode);

byId('btnClearProgram').addEventListener('click', () => {
  if (controller || blocks.length === 0) return;
  blocks.length = 0;
  destination = blocks;
  renderProgram();
  status('Блоки программы очищены.');
});

byId('btnCopyArduinoCode').addEventListener('click', () => {
  const codeText = byId('code').textContent || '';
  if (!codeText) return;
  const btn = byId('btnCopyArduinoCode');
  const markCopied = () => {
    btn.textContent = 'Скопировано ✓';
    setTimeout(() => { btn.textContent = 'Копировать'; }, 1400);
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(codeText).then(markCopied).catch(() => {});
  } else {
    const ta = document.createElement('textarea');
    ta.value = codeText;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    try { document.execCommand('copy'); markCopied(); } catch (_) {}
    ta.remove();
  }
});

byId('reset').addEventListener('click', () => {
  if (controller) return;
  for (const node of parts.values()) node.remove();
  parts.clear();
  wires.clear();
  blocks.length = 0;
  pressed = false;
  destination = blocks;
  selected = null;
  byId('repeat').checked = true;
  initialCircuit();
  drawWires();
  renderProgram();
});

new ResizeObserver(() => {
  if (!board.clientWidth || !board.clientHeight) return;
  for (const [type, node] of parts) {
    if (node.dataset.positioned) bounded(node, node.offsetLeft, node.offsetTop);
    else placeAtDefault(node.dataset.type, node);
  }
  drawWires();
}).observe(board);

function initialCircuit() {
  addPart('uno');
  addPart('led');
}

if (!restoreCircuit()) initialCircuit();
restoreProgram();
source('parts', 'uno', 'Плата Uno');
byId('root-list').onclick = () => setInsertDestination(blocks);
source('parts', 'key', 'Кнопка вызова');
source('parts', 'led', 'Модуль светодиода');
for (const [key, meta] of Object.entries(blockMeta)) {
  if (key === 'analog') continue; // Existing analog blocks remain compatible.
  source('blocks', key, meta.palLabel, meta);
}
renderProgram();

// Workspace views preserve the circuit and program while switching panels.
for (const [id, view] of [['viewCircuit', 'circuit'], ['viewProgram', 'program']]) {
  byId(id).addEventListener('click', () => {
    document.body.dataset.view = view;
    document.querySelectorAll('.editor-tabs button').forEach(button => button.setAttribute('aria-pressed', String(button.id === id)));
    requestAnimationFrame(drawWires);
  });
}
function setPracticeOpen(open) {
  document.body.classList.toggle('practice-open', open);
  byId('viewGuide').setAttribute('aria-pressed', String(open));
  requestAnimationFrame(drawWires);
}
byId('viewGuide').addEventListener('click', () => setPracticeOpen(!document.body.classList.contains('practice-open')));
byId('closePractice').addEventListener('click', () => setPracticeOpen(false));
byId('partSearch').addEventListener('input', event => {
  const query = event.target.value.trim().toLocaleLowerCase('ru');
  const buttons = [...byId('parts').children];
  buttons.forEach(button => { button.hidden = !button.textContent.toLocaleLowerCase('ru').includes(query); });
  byId('searchEmpty').hidden = buttons.some(button => !button.hidden);
});
const partArt = {
  uno: '<rect x="10" y="6" width="60" height="48" rx="4" fill="#147e91"/><rect x="4" y="15" width="15" height="16" fill="#b7c1c5"/><rect x="30" y="33" width="30" height="9" fill="#25373c"/><path d="M22 11h42M22 49h42" stroke="#25373c" stroke-width="6" stroke-dasharray="3 2"/><text x="29" y="28" fill="white" font-size="12">UNO</text>',
  led: '<path d="M33 40v18m14-18v18" stroke="#909a9f" stroke-width="3"/><path d="M26 40V24a14 14 0 0128 0v16z" fill="#ef5757"/><path d="M31 28v-5" stroke="#ffb5ad" stroke-width="4" stroke-linecap="round"/>',
  key: '<path d="M17 18h46M17 43h46" stroke="#8e999f" stroke-width="5"/><rect x="22" y="12" width="36" height="38" rx="3" fill="#b4bfc3"/><circle cx="40" cy="31" r="12" fill="#333c42"/>',
};
for (const [type, module] of Object.entries(extraModules)) {
  source('parts', type, module.name);
  partArt[type] = module.art;
}
for (const button of byId('parts').children) {
  button.insertAdjacentHTML('afterbegin', `<svg class="part-art" viewBox="0 0 80 64" aria-hidden="true">${partArt[button.dataset.type]}</svg>`);
}

byId('batteryExample').addEventListener('click', () => {
  if (controller) return status('Сначала останови симуляцию.');
  for (const node of parts.values()) node.remove();
  parts.clear();
  wires.clear();
  selected = null;
  addPart('battery', 100, 120);
  addPart('led', 440, 150);
  wires.set('anode', 'battery_PLUS');
  wires.set('cathode', 'battery_MINUS');
  light(false);
  drawWires();
  status('Пример без микроконтроллера готов. Нажми «Запустить», чтобы включить питание.');
});

// Persist layout and stable pin IDs, including repeated component types.
let circuitSaveTimer;
function saveCircuit() {
  try {
    localStorage.setItem('ks54-circuit-v1', JSON.stringify({
      version: 1,
      parts: [...parts].map(([id, node]) => ({id, type: node.dataset.type, x: parseFloat(node.style.left) || 0, y: parseFloat(node.style.top) || 0})),
      wires: [...wires]
    }));
  } catch { status('Браузер не разрешил сохранить схему. Позиции сохранятся только до закрытия страницы.'); }
}
function restoreCircuit() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem('ks54-circuit-v1')); } catch { return false; }
  if (!saved || saved.version !== 1 || !Array.isArray(saved.parts) || !Array.isArray(saved.wires)) return false;
  saved.parts = saved.parts.filter(part => part?.type !== 'buzzer');
  const types = ['uno', 'led', 'key', ...Object.keys(extraModules)];
  const ids = new Set();
  for (const part of saved.parts) {
    if (!part || !types.includes(part.type) || typeof part.id !== 'string' ||
      !new RegExp('^' + part.type + '(?:__[1-9][0-9]*)?$').test(part.id) ||
      (part.type === 'uno' && part.id !== 'uno') || ids.has(part.id) ||
      !Number.isFinite(part.x) || !Number.isFinite(part.y)) return false;
    ids.add(part.id);
  }
  for (const part of saved.parts) addPart(part.type, part.x, part.y, part.id);
  for (const pair of saved.wires) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const [target, source] = pair;
    if (typeof target !== 'string' || typeof source !== 'string') continue;
    if (byId(target)?.dataset.wirePin && byId(source)?.dataset.wirePin && !isSourcePin(target) && isSourcePin(source)) wires.set(target, source);
  }
  drawWires();
  status('Схема и позиции компонентов восстановлены.');
  return true;
}
function scheduleCircuitSave() {
  clearTimeout(circuitSaveTimer);
  circuitSaveTimer = setTimeout(saveCircuit, 150);
}
new MutationObserver(scheduleCircuitSave).observe(board, {childList: true, subtree: true, attributes: true, attributeFilter: ['style']});
board.addEventListener('click', scheduleCircuitSave);
board.addEventListener('pointerup', scheduleCircuitSave);
window.addEventListener('pagehide', saveCircuit);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCircuit(); });

function wireAt(clientX, clientY) {
  const box = canvas.getBoundingClientRect();
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineWidth = 14;
  ctx.setLineDash([]);
  let found = null;
  for (const [pin, path] of wirePaths) {
    if (ctx.isPointInStroke(path, clientX - box.left, clientY - box.top)) found = pin;
  }
  ctx.restore();
  return found;
}
board.addEventListener('pointermove', event => {
  const hit = !controller && !wireDrag && !event.target.closest('.node') ? wireAt(event.clientX, event.clientY) : null;
  if (hit === hoveredWire) return;
  hoveredWire = hit;
  board.classList.toggle('over-wire', Boolean(hit));
  board.title = hit ? 'Нажми, чтобы удалить провод' : '';
  drawWires();
});
board.addEventListener('pointerleave', () => {
  hoveredWire = null; board.classList.remove('over-wire'); board.title = ''; drawWires();
});
board.addEventListener('click', event => {
  if (controller || wireDrag || event.target.closest('.node')) return;
  const pin = wireAt(event.clientX, event.clientY);
  if (!pin) return;
  wires.delete(pin);
  hoveredWire = null; board.classList.remove('over-wire'); board.title = '';
  drawWires(); scheduleCircuitSave();
  status('Провод удалён. Чтобы вернуть соединение, протяни его между контактами.');
});

// Wheel changes only the control under the pointer; Ctrl+wheel keeps browser zoom.
document.addEventListener('wheel', event => {
  const input = event.target.closest('input[type="number"], input[type="range"]');
  if (!input || input.disabled || input.readOnly || event.ctrlKey || !event.deltaY) return;
  event.preventDefault();
  const step = (Number(input.step) || 1) * (event.shiftKey ? 10 : 1);
  const minimum = input.min === '' ? -Infinity : Number(input.min);
  const maximum = input.max === '' ? Infinity : Number(input.max);
  input.value = Math.max(minimum, Math.min(maximum, (Number(input.value) || 0) + (event.deltaY < 0 ? step : -step)));
  input.dispatchEvent(new Event('input', {bubbles:true}));
  input.dispatchEvent(new Event('change', {bubbles:true}));
}, {passive:false});

function programSnapshot() {
  function encode(list) {
    return list.map(block => ({
      type: block.type, pin: block.pin, analogPin: block.analogPin,
      operator: block.operator, threshold: block.threshold,
      ms: block.ms, times: block.times,
      body: encode(block.body), other: encode(block.other)
    }));
  }
  return {version: 1, repeat: byId('repeat').checked, blocks: encode(blocks)};
}
function saveProgram() {
  try { localStorage.setItem('ks54-program-v1', JSON.stringify(programSnapshot())); }
  catch { status('Браузер не разрешил сохранить программу. Она останется доступна до закрытия страницы.'); }
}
function decodeProgram(saved) {
  if (!saved || saved.version !== 1 || typeof saved.repeat !== 'boolean') throw new Error('Invalid program');
  let count = 0;
  function integer(value, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) throw new Error('Invalid value');
    return value;
  }
  function decode(list, depth = 0) {
    if (!Array.isArray(list) || depth > 40) throw new Error('Invalid blocks');
    return list.map(item => {
      if (++count > 5000 || !item || !Object.hasOwn(blockMeta, item.type)) throw new Error('Invalid block');
      const block = createBlock(item.type);
      if (['high', 'low'].includes(item.type)) {
        if (!outputPins.includes(item.pin)) throw new Error('Invalid pin');
        block.pin = item.pin;
      }
      if (item.type === 'wait') block.ms = integer(item.ms, 1, 10000);
      if (item.type === 'loop') block.times = integer(item.times, 1, 20);
      if (item.type === 'analog') {
        if (!['a0', 'a1'].includes(item.analogPin) || !['>', '<', '>=', '<='].includes(item.operator)) throw new Error('Invalid analog condition');
        block.analogPin = item.analogPin; block.operator = item.operator;
        block.threshold = integer(item.threshold, 0, 1023);
      }
      block.body = decode(item.body, depth + 1);
      block.other = decode(item.other, depth + 1);
      return block;
    });
  }
  return {blocks: decode(saved.blocks), repeat: saved.repeat};
}
function restoreProgram() {
  try {
    const raw = localStorage.getItem('ks54-program-v1');
    if (!raw) return;
    const saved = decodeProgram(JSON.parse(raw));
    blocks.splice(0, blocks.length, ...saved.blocks);
    destination = blocks;
    byId('repeat').checked = saved.repeat;
  } catch { status('Не удалось восстановить сохранённую программу. Можно собрать новую.'); }
}
window.addEventListener('pagehide', saveProgram);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgram(); });

byId('openSpecialty').addEventListener('click', () => byId('specialtyDialog').showModal());
byId('closeSpecialty').addEventListener('click', () => byId('specialtyDialog').close());
byId('specialtyPractice').addEventListener('click', () => {
  byId('specialtyDialog').close();
  setPracticeOpen(true);
});
