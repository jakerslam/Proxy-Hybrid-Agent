import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store,Engine} from '../core.ts';
const flush=()=>new Promise<void>(r=>setImmediate(r));
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'proxy-test-')),store=new Store(dir);
 store.change(s=>{s.configs.b.enabled=true;s.configs.b.delay=10});
 const engine=new Engine(store,async(_s,_u,p)=>p?'revised':'draft');
 return {store,engine,close:()=>{store.db.close();rmSync(dir,{recursive:true,force:true})}};
}
test('private draft steers once and original never sends',async()=>{
 const f=fixture();try{
  f.engine.send('a','Hello');f.engine.tick();await flush();
  const p=f.store.read().pending[0];assert.equal(p.status,'pending');
  f.engine.steer('b',p.id,'Say afternoon');f.engine.tick();await flush();f.engine.tick();
  const s=f.store.read();assert.equal(s.messages.length,2);assert.equal(s.messages[1].text,'revised');assert.equal(s.messages[1].kind,'Steered');
  assert.equal(s.pending[0].instruction,'Say afternoon');assert.equal(s.pending[0].draft,'draft');
 }finally{f.close()}
});
test('direct reply cancels in-flight generation',async()=>{
 const f=fixture();try{
  let resolve!:(s:string)=>void;
  f.engine.llm=()=>new Promise(r=>{resolve=r});
  f.engine.send('a','Hello');f.engine.tick();f.engine.send('b','Human reply');resolve('late');await flush();f.engine.tick();
  assert.deepEqual(f.store.read().messages.map(m=>m.kind),['Direct','Direct']);
 }finally{f.close()}
});
test('new incoming message supersedes draft; disabling cancels',async()=>{
 const f=fixture();try{
  f.engine.send('a','One');f.engine.tick();await flush();
  f.engine.send('a','Two');f.engine.tick();await flush();
  assert.equal(f.store.read().pending[0].status,'cancelled');
  f.store.change(s=>{s.configs.b.enabled=false;f.engine.cancel(s,'b')});
  f.engine.tick();assert.equal(f.store.read().messages.length,2);
 }finally{f.close()}
});
test('zero delay and bounded automatic exchange',async()=>{
 const f=fixture();try{
  f.store.change(s=>{for(const u of ['a','b'] as const){s.configs[u].enabled=true;s.configs[u].delay=0}});
  f.engine.send('a','Hello');
  for(let i=0;i<12;i++){f.engine.tick();await flush()}
  assert.equal(f.store.read().messages.length,7);
 }finally{f.close()}
});
test('generation errors never send',async()=>{
 const f=fixture();try{
  f.engine.llm=async()=>{throw Error('offline')};f.engine.send('a','Hello');f.engine.tick();await flush();f.engine.tick();
  assert.equal(f.store.read().messages.length,1);assert.match(f.store.read().pending[0].error!,/offline/);
 }finally{f.close()}
});
test('expired drafts send only once',async()=>{
 const f=fixture();try{
  f.engine.send('a','Hello');f.engine.tick();await flush();
  f.store.change(s=>{s.pending[0].due=Date.now()-1});
  f.engine.tick();f.engine.tick();assert.equal(f.store.read().messages.length,2);
 }finally{f.close()}
});
