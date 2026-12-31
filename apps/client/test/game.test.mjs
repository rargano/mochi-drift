import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAR_CONFIG, TRACKS, trackCenterline, distanceToRoad } from '@mochi-drift/shared';
import { createNpcRacers } from '../src/npc-racers.ts';
import { createCarContacts } from '../src/car-contacts.ts';
import { createTrackItems } from '../src/track-items.ts';
import { readRecords, saveRecord, bestRecords } from '../src/rankings.ts';

globalThis.matchMedia = () => ({matches: true});
test('player and NPC speeds cap at 90 km/h; each NPC has three randomized paces', () => {
  assert.equal(CAR_CONFIG.topSpeed * 3.6, 90);
  assert.equal(CAR_CONFIG.boostTopSpeed * 3.6, 90);
  const tierSpeeds = [0, .5, .99].map(randomValue => {
    const npc = createNpcRacers(TRACKS[0], () => randomValue);
    const levels = npc.paceLevels();
    npc.dispose();
    return levels;
  });
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(tierSpeeds[i].map(racer => racer.level), [i + 1, i + 1, i + 1]);
    assert.ok(tierSpeeds[i][0].topSpeedKmh < tierSpeeds[i][1].topSpeedKmh);
    assert.ok(tierSpeeds[i][1].topSpeedKmh < tierSpeeds[i][2].topSpeedKmh);
    assert.ok(tierSpeeds[i][2].topSpeedKmh <= 90);
  }
  for (let racer = 0; racer < 3; racer++)
    assert.ok(tierSpeeds[0][racer].topSpeedKmh < tierSpeeds[1][racer].topSpeedKmh && tierSpeeds[1][racer].topSpeedKmh < tierSpeeds[2][racer].topSpeedKmh);
});
for (const track of TRACKS) for (const difficulty of [.8, 1, 1.15]) {
  test(`${track.id}: NPC finish and stay on road, difficulty ${difficulty}`, () => {
    const npc = createNpcRacers(track);
    const path = trackCenterline(track);
    for (let frame = 0; frame < 6000; frame++) {
      npc.update(.05, difficulty);
      if (frame % 20 === 0) for (const body of npc.bodies) {
        assert.ok(distanceToRoad(path, body.root.position) < track.halfWidth);
      }
    }
    assert.equal(npc.finishedCount(), 3);
    const finishers = npc.finishers().sort((a,b) => a.time-b.time);
    assert.equal(finishers[0].name, 'คุณกระต่าย');
    assert.equal(finishers[2].name, 'คุณเต่า');
    npc.dispose(); assert.equal(npc.group.children.length, 0);
  });
}
test('car contacts push both cars apart and suppress repeated impacts', () => {
  const contact = createCarContacts();
  const a = {root: new THREE.Group(), impulse: new THREE.Vector3()};
  const b = {root: new THREE.Group(), impulse: new THREE.Vector3()};
  b.root.position.x = 1;
  assert.equal(contact.update(.016, [a,b]), true);
  assert.ok(a.impulse.x < 0 && b.impulse.x > 0);
  assert.equal(contact.update(.016, [a,b]), false);
  b.root.position.x = 20;
  assert.equal(contact.update(1, [a,b]), false);
  b.root.position.x = 0; contact.reset();
  assert.equal(contact.update(.016, [a,b]), true);
  assert.ok(Number.isFinite(a.impulse.length()));
});
test('pickup respawns and resets without repeated collection', () => {
  const items = createTrackItems(TRACKS[0]);
  const p = items.group.children[0].position;
  const a = {x:p.x-3,z:p.z}, b={x:p.x+3,z:p.z};
  assert.equal(items.update(.016,a,b).boosts,1);
  assert.equal(items.update(.016,a,b).boosts,0);
  assert.equal(items.update(7.1,a,b).boosts,1);
  items.reset(); assert.equal(items.update(.016,a,b).boosts,1);
  items.dispose();
});
test('scores survive reload; corrupt or unavailable storage fails safely', () => {
  let data = null;
  globalThis.localStorage = {getItem:()=>data, setItem:(_key,value)=>{data=value;}};
  const record = {name:'นักแข่ง',track:TRACKS[0].id,mode:'solo',time:52,place:1,score:100};
  assert.equal(saveRecord(record),true);
  assert.deepEqual(readRecords(),[record]);
  data = '{broken'; assert.deepEqual(readRecords(),[]);
  globalThis.localStorage.setItem=()=>{throw new Error('storage blocked');};
  assert.equal(saveRecord(record),false);
});
test('rankings isolate modes/tracks and retain best result per player', () => {
  const base = {name:'A',track:'fire',mode:'solo',time:52,place:1,score:100};
  const entries = [base,{...base,time:45},{...base,name:'B',time:47}, {...base,name:'C',place:2,score:70,time:30}, {...base,track:'sea',time:10}, {...base,mode:'npc',time:10}];
  assert.deepEqual(bestRecords(entries,'fire','solo').map(r=>[r.name,r.time]),[['A',45],['B',47],['C',30]]);
});
test('invalid results do not overwrite storage and QA results use a separate key', () => {
  const data = new Map();
  globalThis.localStorage = {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const record = {name:'A',track:'fire',mode:'solo',time:40,place:1,score:100};
  saveRecord(record);
  saveRecord({...record,name:'QA'},'qa');
  assert.equal(readRecords()[0].name,'A'); assert.equal(readRecords('qa')[0].name,'QA');
  assert.equal(saveRecord({...record,name:' '}),false);
  assert.equal(saveRecord({...record,score:9999}),false);
  assert.equal(saveRecord({...record,time:NaN}),false);
  assert.equal(readRecords().length,1);
});
test('storage retention is limited to latest 200 finishes', () => {
  let value = null;
  globalThis.localStorage = {getItem:()=>value,setItem:(_k,v)=>{value=v;}};
  for(let i=0;i<205;i++) saveRecord({name:`P${i}`,track:'fire',mode:'solo',time:50,place:1,score:100});
  assert.equal(readRecords().length,200); assert.equal(readRecords()[0].name,'P204');
});
