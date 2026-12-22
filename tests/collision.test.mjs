import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const src = await readFile(new URL('../docs/js/collision.js', import.meta.url), 'utf8');
const { createCollisionWorld } = await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const wall={minX:2,maxX:2.12,minZ:-4,maxZ:4};
const c=createCollisionWorld([wall],(x,z)=>Math.abs(x)<20&&Math.abs(z)<20);
for(const r of [.45,.60]) {
  let a=c.move(0,0,12,0,r);
  assert(a.x<=2-r && a.blockedX,'sweep cannot tunnel through a thin wall at bike speed');
  let b=c.move(1.2,0,2,3,r);
  assert(b.x<=2-r && b.z>2.9,'wall slides along free axis');
  let escape=c.move(1.8,0,-1,0,r);
  assert(escape.x<1,'standing up inside legacy inflated seat can escape');
  let outside=c.move(19,0,8,0,r);
  assert(outside.x<20 && outside.blockedX,'movement respects bounds');
}
console.log('PASS swept collision, wall slide, seat escape, bounds (walking and cycling)');
