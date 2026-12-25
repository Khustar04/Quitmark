import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocalDateString } from '../src/utils/streaks/dateUtils.js';
import { setActiveUserId } from '../src/utils/auth/sessionGuard.js';
import { queueCheckin, queuedCheckins, withQueuedCheckins, flushCheckins } from '../src/services/checkinQueue.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key),
  setItem: (key,value) => storage.set(key,value),
};
const row = {userId:'a', habitId:'h', day:getLocalDateString(), status:'completed'};
test.beforeEach(() => {
  storage.clear();
  setActiveUserId('a');
  queueCheckin(row);
});

test('offline check-ins survive reload and latest edit wins',async () => {
  queueCheckin({...row,status:'missed'});
  const reloaded = await import('../src/services/checkinQueue.js?reload');
  assert.equal(reloaded.queuedCheckins('a').length,1);
  assert.equal(reloaded.withQueuedCheckins('a',[])[0].status,'missed');
  assert.deepEqual(withQueuedCheckins('b',[]),[]);
  assert.deepEqual(withQueuedCheckins('a',[],'another'),[]);
});
test('undo offline suppresses the existing record',()=>{
  queueCheckin({...row,status:'pending'});
  assert.deepEqual(withQueuedCheckins('a',[{habit_id:'h',check_in_date:row.day}]),[]);
});
test('switching account blocks replay',async()=>{
  setActiveUserId('b');
  let calls=0;
  await flushCheckins('a',()=>calls++,()=>{});
  assert.equal(calls,0);
  assert.equal(queuedCheckins('a').length,1);
});
test('failed replay stays queued and concurrent retries send once',async()=>{
  await flushCheckins('a',async()=>{throw Error('offline')},()=>{});
  assert.equal(queuedCheckins('a').length,1);
  let calls=0;
  const retry=()=>flushCheckins('a',async()=>++calls,()=>{});
  await Promise.all([retry(),retry()]);
  assert.equal(calls,1);
  assert.deepEqual(queuedCheckins('a'),[]);
});
test('expired entry rolls back without submitting a backdated record',async()=>{
  storage.clear();
  queueCheckin({...row,day:'2000-01-01'});
  let calls=0, expired=false;
  await flushCheckins('a',()=>calls++,(_row,_saved,stale)=>{expired=stale});
  assert.equal(calls,0);
  assert.equal(expired,true);
  assert.deepEqual(queuedCheckins('a'),[]);
});
