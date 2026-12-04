const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = fs.readFileSync(require('node:path').join(__dirname, '../assignments.js'), 'utf8');
const context = {}; vm.createContext(context); vm.runInContext(src.slice(0, src.indexOf('(() =>')), context);
const evaluate = context.evaluateAssignmentProgram;
const high = {type:'high',pin:'d13'}, low = {type:'low',pin:'d13'};
const pause = {type:'wait',ms:300};
const flashes = evaluate([{type:'loop',times:3,body:[high,pause,low,pause]}],false);
assert.equal(flashes.trace.filter(e=>e.kind==='hold').length,6);
assert.equal(flashes.value,false);
for (const [pin,operator,threshold,values] of [['a0','>',512,[0,512,513,1023]],['a1','<',400,[0,399,400,1023]]]) {
 for (const value of values) {
  const result=evaluate([{type:'analog',analogPin:pin,operator,threshold,body:[high],other:[low]}],false,{[pin]:value});
  assert.equal(result.error,null);
  assert.equal(result.value,operator==='>'?value>threshold:value<threshold);
 }
}
const two=evaluate([high,{type:'low',pin:'d8'},pause,low,{type:'high',pin:'d8'},pause],false);
const holds=two.trace.filter(e=>e.kind==='hold');
assert.equal(holds[0].outputs.d13,true);assert.equal(holds[0].outputs.d8,false);
assert.equal(holds[1].outputs.d13,false);assert.equal(holds[1].outputs.d8,true);
assert(evaluate([{type:'loop',times:Infinity,body:[]}],false).error);
console.log('PASS: three flashes, independent LED traces, analog thresholds, execution bounds');
