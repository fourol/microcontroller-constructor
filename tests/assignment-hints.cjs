const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
class Element {
  constructor() { this.children = []; this.value = '0'; this.dataset = {}; }
  append(...nodes) { this.children.push(...nodes); }
  prepend(node) { this.children.unshift(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener() {}
}
const elements = new Map();
const get = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
const parts = new Map();
const blocks = [];
const context = {document: {getElementById: get, createElement: () => new Element(), addEventListener() {}, body: new Element()},
  MutationObserver: class { observe() {} }, clearTimeout, setTimeout, parts, blocks, wires: new Map(), connected: () => true};
vm.createContext(context);
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../assignments.js'), 'utf8'), context);
const help = () => get('assignmentResults').children[0];
const button = () => help().children.at(-1);
get('checkAssignment').onclick();
assert.match(help().children[1].textContent, /Добавь плату Uno/);
assert.equal(button().textContent, 'Не понятно — покажи пример');
button().onclick();
assert.match(help().children.at(-2).innerHTML, /task-wire-picture/);
get('checkAssignment').onclick();
assert.equal(button().textContent, 'Смотреть анимацию решения');
parts.set('uno', {dataset: {type: 'uno'}});
get('checkAssignment').onclick();
assert.match(help().children[1].textContent, /Подключи анод/);
assert.equal(button().textContent, 'Не понятно — покажи пример');
parts.set('led', {dataset: {type: 'led'}});
get('checkAssignment').onclick();
button().onclick();
assert.match(help().children.at(-2).innerHTML, /task-program-picture/);
assert.equal(blocks.length, 0);
blocks.push({type: 'high', pin: 'd13'});
get('checkAssignment').onclick();
assert.match(get('assignmentResults').children[0].textContent, /Задание выполнено/);
get('assignmentSelect').onchange();
assert.equal(get('assignmentResults').children.length, 0);
console.log('PASS: targeted hints, escalation, new error reset, wiring/program visuals, success and task reset');
