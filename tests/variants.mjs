import { compileLayout, validateLayout, DEFAULT_INVENTORY } from '../src/sim/parts.js';
import { runToEnd } from '../src/sim/engine.js';
import { parseCue, measure } from '../src/sim/measure.js';

function run(name, layout, cue) {
  const v = validateLayout(layout, DEFAULT_INVENTORY);
  if (!v.ok) { console.log(name, 'INVALID', v.errors); return; }
  const m = compileLayout(layout);
  const w = runToEnd(m);
  const r = measure(w, parseCue(cue), m);
  console.log(name.padEnd(26), r.passed ? 'PASS' : 'fail', '|', r.summary, '| t=' + w.t.toFixed(2));
}

run('sample', {parts:[{id:'ramp-a',type:'ramp',x:-5.0,y:4.4,run:6.4,drop:0.9,dir:'right'},{id:'s1',type:'striker',slot:'above'},{id:'s2',type:'striker',slot:'below'},{id:'linkage',type:'linkage'}],marble:{on:'ramp-a'}}, 'Ring the bell twice, then raise the paper moon. Use one marble.');
run('above only', {parts:[{id:'ramp-a',type:'ramp',x:-5.0,y:4.4,run:6.4,drop:0.9,dir:'right'},{id:'s1',type:'striker',slot:'above'},{id:'linkage',type:'linkage'}],marble:{on:'ramp-a'}}, 'Ring the bell once, then raise the moon.');
run('below from right', {parts:[{id:'ramp-a',type:'ramp',x:7.4,y:2.6,run:3.0,drop:1.1,dir:'left'},{id:'s2',type:'striker',slot:'below'},{id:'linkage',type:'linkage'}],marble:{on:'ramp-a'}}, 'Ring the bell once, then raise the moon.');
run('lever start', {parts:[{id:'lev',type:'lever',x:-6.0,y:4.15,length:2.6,tilt:0.3,dir:'right'},{id:'ramp-a',type:'ramp',x:-4.3,y:3.5,run:6.3,drop:0.35,dir:'right'},{id:'s1',type:'striker',slot:'above'},{id:'s2',type:'striker',slot:'below'},{id:'linkage',type:'linkage'}],marble:{on:'lev'}}, 'Ring the bell twice, then raise the paper moon. Use one marble.');
run('floor lane + stop', {parts:[{id:'ramp-a',type:'ramp',x:-7.0,y:1.6,run:3.4,drop:1.5,dir:'right'},{id:'st',type:'stop',x:2.0,height:0.8},{id:'linkage',type:'linkage'}],marble:{on:'ramp-a'}}, 'Roll the marble across the floor.');
run('leftwards', {parts:[{id:'ramp-a',type:'ramp',x:6.9,y:4.4,run:3.2,drop:0.5,dir:'left'},{id:'s1',type:'striker',slot:'above-left'},{id:'s2',type:'striker',slot:'below-left'}],marble:{on:'ramp-a'}}, 'Ring the bell twice.');
