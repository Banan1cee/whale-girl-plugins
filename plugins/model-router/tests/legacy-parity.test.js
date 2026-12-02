'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const old=require('../legacy/plugin').hooks['chat.generate'];
const current=require('../plugin').providers['chat.generate@1'];
const complete=text=>Response.json({choices:[{message:{content:text}}]});
const settings={channelsJson:JSON.stringify([{id:'local',provider:'custom',baseUrl:'http://192.168.1.25:9000/v1',model:'fixture'}]),simpleChannelId:'local'};
const input=text=>({message:{platform:'wechat',chatType:'group',chatId:'fixture',text,replyToBot:true},system:'host-system',turns:[{role:'assistant',content:'previous'},{role:'user',content:text}]});
test('legacy channelsJson, group/reply routing and default short-question policy match old decisions',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',async(u,o)=>{calls.push([String(u),JSON.parse(o.body)]);return complete('answer')});
 for(const text of ['你喜欢什么颜色','早安','我好开心啊','继续说','你好'+ '呀'.repeat(100),'比较两个方案','查一下今天价格','a\nb','/help','']){
   const next=input(text);const before=calls.length;
   const a=await old({...next,settings,history:next.turns.map(x=>({role:x.role,text:x.content}))});
   const oldCalls=calls.splice(before);
   const b=await current(next,{settings,signal:new AbortController().signal});const nextCalls=calls.splice(before);
   assert.deepEqual(b,a.text?a:{action:'pass'},text);assert.deepEqual(nextCalls,oldCalls,text);
 }
});
test('configured history, system prompt, local 404 retry and failure fallback match old behavior',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',async(u,o)=>{calls.push({url:String(u),body:JSON.parse(o.body)});return String(u).includes('/v1/')?new Response('',{status:404}):complete('answer')});
 const value=input('你喜欢蓝色吗');const config={...settings,historyLimit:1,fallbackSystemPrompt:'legacy-system'};
 const result=await current(value,{settings:config,signal:new AbortController().signal});assert.equal(result.text,'answer');
 assert.equal(calls.length,2);assert.match(calls[0].url,/\/v1\/chat\/completions/);assert.doesNotMatch(calls[1].url,/\/v1/);
 assert.deepEqual(calls[1].body.messages,[{role:'system',content:'legacy-system'},{role:'assistant',content:'previous'},{role:'user',content:'你喜欢蓝色吗'}]);
 assert.deepEqual(await current({...value,webText:'evidence'},{settings:config,signal:new AbortController().signal}),{action:'pass'});
});
test('legacy request cancellation cannot trigger a fallback generation',async t=>{
 const abort=new AbortController();let started;
 t.mock.method(globalThis,'fetch',(_u,o)=>new Promise((resolve,reject)=>{o.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});started();}));
 const ready=new Promise(r=>{started=r});const result=current(input('你喜欢啥'),{settings,signal:abort.signal});await ready;abort.abort();await assert.rejects(result,{name:'AbortError'});
});
