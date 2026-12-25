import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as goals from '../src/services/goalService.js';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(name, context, next) {
    const stub = {
      '../lib/supabase': 'export default globalThis.db',
      './authService': 'export const isClockSkewError=e=>e.skew,isAuthenticationError=()=>false,refreshSessionOrThrow=async()=>{throw Error("Expired")}'
    }[name];
    return stub ? {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)} : next(name,context);
  }
`));

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key,value) => storage.set(key,value),
  removeItem: key => storage.delete(key),
};
let rows, failure, writes;
globalThis.db = {
  from() {
    let value, operation = 'read';
    const filters = {};
    function execute() {
      if (failure) return failure;
      const selected = rows.filter(row => Object.entries(filters).every(([k,v]) => row[k] === v));
      if (operation === 'read') return {data: selected};
      writes++;
      if (operation === 'delete') {
        rows = rows.filter(r => !selected.includes(r));
        return {data:selected};
      }
      if (operation === 'update' && !selected.length) return {error:{message:'Conflict'},status:406};
      rows = [value];
      return {data:value};
    }
    return {
      select(){return this}, eq(k,v){filters[k]=v;return this},
      upsert(v){value=v;operation='upsert';return this},
      insert(v){value=v;operation='insert';return this},
      update(v){value=v;operation='update';return this},
      delete(){operation='delete';return this},
      order: execute, single: execute, then(resolve){resolve(execute())},
    };
  }
};
const original = {id:'g',name:'old',user_id:'u',updated_at:'2026-03-01T00:00:00Z'};
test.beforeEach(async () => {
  storage.clear();
  goals.invalidateGoalsCache();
  rows=[original]; failure=null; writes=0;
  await goals.getGoals('u');
});
test('empty server list never uploads stale cache',async()=>{
  rows=[];
  assert.deepEqual(await goals.getGoals('u',{force:true}),[]);
  assert.equal(writes,0);
});
test('offline edit survives refresh and syncs on reconnect',async()=>{
  failure={status:0,error:{message:'Failed to fetch'}};
  await goals.saveGoal({...original,name:'edit'},'u');
  assert.equal(goals.readCachedGoals('u')[0].name,'edit');
  failure=null;
  assert.equal((await goals.getGoals('u',{force:true}))[0].name,'edit');
  assert.equal(rows[0].name,'edit');
});
test('permission failure rejects edit and preserves previous name',async()=>{
  failure={status:403,error:{message:'Denied'}};
  await assert.rejects(goals.saveGoal({...original,name:'edit'},'u'));
  assert.equal(goals.readCachedGoals('u')[0].name,'old');
});
test('failed session recovery cannot confirm a deletion',async()=>{
  failure={error:{skew:true}};
  assert.equal(await goals.deleteGoal('g','u').catch(()=>false),false);
  assert.equal(goals.readCachedGoals('u').length,1);
});
test('zero deleted rows cannot confirm a deletion',async()=>{
  rows=[];
  assert.equal(await goals.deleteGoal('g','u'),false);
});
test('a one-day goal counts only its starting day',()=>{
  const stats=goals.calculateGoalStats({duration_days:1,start_date:'2026-03-08',target_date:'2026-03-09',habit_ids:['h']},
    [{id:'h'}],{h:['2026-03-08','2026-03-09'].map(check_in_date=>({check_in_date,status:'completed'}))},'2026-03-09');
  assert.equal(stats.completedDaysCount,1);
});
test('spring forward is a full calendar day',()=>{
  globalThis.process.env.TZ='America/New_York';
  const stats=goals.calculateGoalStats({duration_days:1,start_date:'2026-03-08'},[],{},'2026-03-09');
  assert.equal(stats.daysElapsed,1);
});
test('goal dates stay local at 1 AM IST',()=>{
  globalThis.process.env.TZ='Asia/Kolkata';
  assert.deepEqual(goals.goalDates(1,new Date('2026-12-25T01:00:00+05:30')),
    {start_date:'2026-12-25',target_date:'2026-12-26'});
});

test('conflicting edits stay local until explicitly discarded',async()=>{
  failure={status:0,error:{message:'Failed to fetch'}};
  await goals.saveGoal({...original,name:'draft'},'u');
  failure=null;
  rows=[{...original,name:'other device',updated_at:'2026-04-01T00:00:00Z'}];
  assert.equal((await goals.getGoals('u'))[0].name,'draft');
  assert.equal(writes,0);
  assert.equal(goals.discardDraft('u','g')[0].name,'other device');
});
test('remote deletion cannot be undone by a pending edit',async()=>{
  failure={status:0,error:{message:'Failed to fetch'}};
  await goals.saveGoal({...original,name:'draft'},'u');
  failure=null;
  rows=[];
  await goals.getGoals('u');
  assert.equal(writes,0);
  assert.equal(goals.pendingGoals('u')[0].goal.name,'draft');
  assert.deepEqual(goals.readCachedGoals('another'),[]);
});
test('offline creation syncs once and clears the pending draft',async()=>{
  failure={status:0,error:{message:'Failed to fetch'}};
  const created=await goals.saveGoal({name:'new'},'u');
  failure=null;
  await Promise.all([goals.getGoals('u'), goals.getGoals('u')]);
  assert.equal(rows[0].id,created.id);
  assert.equal(writes,1);
  assert.deepEqual(goals.pendingGoals('u'),[]);
});
test('confirmed deletion clears local cache',async()=>{
  assert.equal(await goals.deleteGoal('g','u'),true);
  assert.deepEqual(goals.readCachedGoals('u'),[]);
});
