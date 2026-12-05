import assert from "node:assert/strict";
import { test } from "node:test";
import { createBookAiTurnProcessor } from "../services/bookAiTurnProcessor.js";
import { createBookAiFixtureWorker } from "../workers/bookAiFixtureWorker.js";

test("serializes fixture scans and drains before shutdown",async()=>{
  let scans=0,release;
  const processor={async scanOnce({limit}){
    assert.equal(limit,5);scans++;
    await new Promise(resolve=>{release=resolve;});
    return [{outcome:"completed"}];
  }};
  const worker=createBookAiFixtureWorker({processor,intervalMs:1000,batchSize:5});
  worker.start();
  const initial=worker.tick();
  await Promise.resolve();
  assert.equal(worker.tick(),initial);
  assert.equal(scans,1);
  let closed=false;
  const drain=worker.close();
  assert.equal(worker.close(),drain);
  const close=drain.then(()=>{closed=true;});
  await Promise.resolve();
  assert.equal(closed,false);
  release();
  await close;
  assert.equal(worker.health().status,"stopped");
  assert.equal(worker.health().totals.completed,1);
  await worker.tick();
  assert.equal(scans,1);
  assert.throws(()=>worker.start(),/closed/);
});

test("exposes only bounded failure state and retries a failed scan",async()=>{
  let count=0;
  const worker=createBookAiFixtureWorker({processor:{async scanOnce(){
    if(++count===1) throw new Error("Synthetic private error detail");
    return [{outcome:"deferred"}];
  }},intervalMs:1000});
  try {
    worker.start();await worker.tick();
    assert.equal(worker.health().status,"degraded");
    assert.doesNotMatch(JSON.stringify(worker.health()),/private error/);
    await worker.tick();
    assert.equal(worker.health().status,"healthy");
    assert.equal(worker.health().totals.deferred,1);
  }finally{await worker.close();}
});

test("rejects a configured Core deadline at or beyond the fixture lock wait",()=>{
  for(const createBookingTimeoutMs of [12000,60000])assert.throws(()=>createBookAiTurnProcessor({gateway:{createBookingTimeoutMs}}),/timeout must be below 12000ms/);
});
