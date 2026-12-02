const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = readFileSync(require('node:path').join(__dirname, '../app.js'), 'utf8');
const start = source.indexOf("byId('run').addEventListener('click'");
const end = source.indexOf("byId('repeat').addEventListener", start);
const elements = {};
const handlers = {};
const events = [];
const context = {
  AbortController, setTimeout, clearTimeout,
  controller: null, batteryRunning: false,
  parts: new Map([['uno', {}]]), blocks: [],
  byId: id => elements[id] ||= {disabled: id === 'stop', checked: false, addEventListener: (type, fn) => { handlers[id] = fn; }},
  status: message => events.push(message),
  renderProgram() {}, updatePoweredModules(on) { events.push(['power', on]); }, drawWires() {},
  light(on, pin) { events.push(['light', on, pin]); },
  blockOutputPin: block => block.pin || 'd13',
  document: {querySelectorAll: () => []},
};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('function pause('), start) + source.slice(start, end), context);
(async () => {
  context.blocks = [{type:'high',pin:'d9'}, {type:'wait',ms:1}, {type:'low',pin:'d9'}];
  await handlers.run();
  assert(events.some(e => Array.isArray(e) && e[0] === 'light' && e[1] === true && e[2] === 'd9'));
  assert.equal(context.controller, null);
  assert.equal(elements.run.disabled, false);
  assert.equal(elements.stop.disabled, true);
  assert.equal(events.at(-1), 'Программа завершена.');
  elements.repeat.checked = true;
  const running = handlers.run();
  assert(context.controller);
  assert.equal(elements.run.disabled, true);
  handlers.stop(); await running;
  assert.equal(events.at(-1), 'Симуляция остановлена.');
  context.blocks = [];
  const powered = handlers.run();
  assert(context.controller); handlers.stop(); await powered;
  elements.repeat.checked = false;
  context.blocks = [{type:'high'}];
  context.light = on => { if (on) throw new Error('test failure'); };
  await handlers.run();
  assert.equal(elements.run.disabled, false);
  assert.equal(context.controller, null);
  assert.equal(events.at(-1), 'Ошибка симуляции: test failure');
  console.log('PASS: execution, stop, restart, empty-program power, error recovery');
})().catch(error => { console.error(error); process.exitCode = 1; });
