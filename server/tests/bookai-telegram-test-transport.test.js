import assert from "node:assert/strict";
import { test } from "node:test";
import { assertDurableIngressAccepted, createTelegramTestTransport } from "../../scripts/bookai/telegram-test-transport.mjs";

const token="100001:"+"x".repeat(35);
const pairingCode="a".repeat(32);
const now=()=>1_800_000_000_000;
const reply=result=>new Response(JSON.stringify({ok:true,result}),{status:200,headers:{"content-type":"application/json"}});
const update=(id,chat,text,extra={})=>({update_id:id,message:{message_id:id,date:now()/1000,
  from:{id:chat,is_bot:false,first_name:"Unprojected"},chat:{id:chat,type:"private",username:"Unprojected"},text,...extra}});
function fixture({username="BookAiTestbot",webhook="",batches=[]}={}){
  const calls=[];
  const transport=createTelegramTestTransport({token,now,pairingCode,fetchImpl:async(url,options)=>{
    assert.equal(url.origin,"https://api.telegram.org");
    assert.ok(url.pathname.startsWith("/bot"+token+"/"));
    assert.equal(options.redirect,"error");
    const method=url.pathname.split("/").at(-1);
    const body=options.body?JSON.parse(options.body):undefined;
    calls.push({method,body});
    if(method==="getMe")return reply({id:100001,is_bot:true,username});
    if(method==="getWebhookInfo")return reply({url:webhook});
    if(method==="getUpdates")return reply(batches.shift()||[]);
    if(method==="sendMessage")return reply({message_id:99,chat:{id:body.chat_id}});
    throw new Error("Unexpected call.");
  }});
  const send=(chat,text="Hello")=>transport.send(new URL("https://api.telegram.org/bot"+transport.fixtureToken+"/sendMessage"),{method:"POST",body:JSON.stringify({chat_id:chat,text})});
  return {transport,calls,send};
}
test("only the verified dedicated test bot and no existing webhook",async()=>{
  for(const options of [{username:"DifferentBot"},{webhook:"https://example.test"}]){
    const {transport,calls}=fixture(options);
    await assert.rejects(transport.verify());
    await assert.rejects(transport.pollOnce(async()=>{}));
    assert.ok(calls.every(c=>["getMe","getWebhookInfo"].includes(c.method)));
    transport.close();
  }
});
test("explicit pairing, strict direct text projection and exact recipient only",async()=>{
  const {transport,calls,send}=fixture({batches:[
    [update(1,200,"/start"),update(2,300,"/start "+pairingCode,{forward_origin:{}}),
     update(3,400,"/start "+pairingCode,{date:now()/1000-1}),update(4,500,"/start "+pairingCode),
     update(5,600,"hello"),update(6,500,"/consent")],
    [update(7,600,"/start "+pairingCode),update(8,500,"Book a repair")]]});
  await transport.verify();
  await assert.rejects(send(500));
  const accepted=[];
  await transport.pollOnce(async x=>accepted.push(x));
  await transport.pollOnce(async x=>accepted.push(x));
  assert.equal(transport.paired(),true);
  assert.deepEqual(accepted.map(x=>[x.update_id,x.message.text]),[[4,"/start"],[6,"/consent"],[8,"Book a repair"]]);
  assert.equal(accepted[0].message.from.first_name,undefined);
  assert.equal(accepted[0].message.chat.username,undefined);
  assert.equal(JSON.stringify(accepted).includes(pairingCode),false);
  await assert.rejects(send(600));
  assert.equal((await send(500)).status,200);
  await assert.rejects(transport.send("https://example.test/",{method:"POST",body:"{}"}));
  assert.equal(calls.filter(c=>c.method==="sendMessage").length,1);
  assert.equal(calls.filter(c=>c.method==="getUpdates")[1].body.offset,7);
  transport.close();
  await assert.rejects(send(500));
});
test("durable ingress rejection does not acknowledge the paired update",async()=>{
  const paired=update(1,500,"/start "+pairingCode);
  const {transport,calls}=fixture({batches:[[paired],[paired]]});
  await transport.verify();
  await assert.rejects(transport.pollOnce(async()=>{throw new Error("Fixture retry");}));
  await transport.pollOnce(async x=>assert.equal(x.message.text,"/start"));
  assert.equal(calls.filter(c=>c.method==="getUpdates")[1].body.offset,undefined);
  transport.close();
});
test("shutdown aborts an in-flight paired send without another attempt",async()=>{
  let sendSignal,sendStarted,sendCalls=0;
  const started=new Promise(resolve=>{sendStarted=resolve;});
  const transport=createTelegramTestTransport({token,now,pairingCode,fetchImpl:async(url,options)=>{
    const method=url.pathname.split("/").at(-1);
    if(method==="getMe")return reply({id:100001,is_bot:true,username:"BookAiTestbot"});
    if(method==="getWebhookInfo")return reply({url:""});
    if(method==="getUpdates")return reply([update(1,500,"/start "+pairingCode)]);
    if(method==="sendMessage"){
      sendCalls++;
      sendSignal=options.signal;
      sendStarted();
      return new Promise((resolve,reject)=>sendSignal.addEventListener("abort",()=>reject(new Error("Canceled")),{once:true}));
    }
    throw new Error("Unexpected request.");
  }});
  await transport.verify();
  await transport.pollOnce(async()=>{});
  const pending=transport.send(new URL("https://api.telegram.org/bot"+transport.fixtureToken+"/sendMessage"),{method:"POST",body:JSON.stringify({chat_id:500,text:"Test"}),signal:new AbortController().signal});
  const rejection=assert.rejects(pending);
  await started;
  transport.close();
  await rejection;
  assert.equal(sendSignal.aborted,true);
  assert.equal(sendCalls,1);
});

test("committed duplicate ingress response advances the poll offset; other responses fail closed",async()=>{
  const paired=update(1,500,"/start "+pairingCode);
  const {transport,calls}=fixture({batches:[[paired],[paired],[update(2,500,"/consent")]]});
  const response=(status,body)=>new Response(JSON.stringify(body),{status});
  await transport.verify();
  await assert.rejects(transport.pollOnce(async()=>{throw new Error("Synthetic interrupted response");}));
  await transport.pollOnce(async()=>assertDurableIngressAccepted(response(200,{accepted:true,duplicate:true})));
  await transport.pollOnce(async()=>assertDurableIngressAccepted(response(202,{accepted:true})));
  assert.equal(calls.filter(c=>c.method==="getUpdates")[2].body.offset,2);
  for(const [status,body] of [[200,{accepted:true}],[200,{duplicate:true}],[202,{accepted:false}],[422,{accepted:true}]]){
    await assert.rejects(assertDurableIngressAccepted(response(status,body)));
  }
  transport.close();
});
