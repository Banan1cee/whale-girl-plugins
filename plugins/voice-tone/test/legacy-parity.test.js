'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {providers}=require('../plugin');
const input={message:{platform:'wechat',chatType:'private',chatId:'test',senderId:'synthetic',text:'你好'},text:'哈哈你来了'};
const config={Enabled:true,Private:true,Groups:true,Probability:25};
function context(settings={},presets=null,values=config){return {settings,host:{call:async(name)=>{assert.equal(name,'voice.settings@1');return {config:values,presets};}}};}
test('概率覆盖、预设语气、自定义规则和旧文件 active 保持有效',async()=>{
 const p={active:'custom',presets:{custom:{instructions:'合成语气',voiceChance:100,tags:[{words:['哈哈'],tag:'[轻笑]'}]}}};
 const result=await providers['chat.before_send@1'](input,context({},p));
 assert.match(result.text,/\[轻笑\]/);assert.deepEqual(result.voice,{delivery:'voice',instructions:'合成语气'});
 const text=await providers['chat.before_send@1'](input,context({voiceChanceOverride:0},p));
 assert.equal(text.text,input.text);assert.equal(text.voice.delivery,'text');
 const custom=await providers['chat.before_send@1'](input,context({presetsJson:JSON.stringify(p)},null));assert.deepEqual(custom,result);
});
test('语音关闭、零概率、文字要求与插件停用遵守用户设置',async()=>{
 for(const c of [{...config,Enabled:false},{...config,Private:false}]) assert.deepEqual(await providers['chat.before_send@1'](input,context({},null,c)),{text:input.text});
 assert.equal((await providers['chat.before_send@1'](input,context({},null,{...config,Probability:0}))).voice.delivery,'text');
 assert.equal((await providers['chat.before_send@1']({...input,message:{...input.message,text:'不要语音，用文字回复'}},context({voiceChanceOverride:100}))).voice.delivery,'text');
 assert.deepEqual(await providers['chat.before_send@1'](input,context({enabled:false})),{text:input.text});
});
test('引号里的台词不否决语音请求；并发轮次语气和通道隔离',async()=>{
 const a={...input,message:{...input.message,text:'用语音说：“别来烦我了”'}};
 const [voice,text]=await Promise.all([providers['chat.before_send@1'](a,context({voiceChanceOverride:0,preset:'gentle'})),providers['chat.before_send@1'](input,context({voiceChanceOverride:0,preset:'cold'}))]);
 assert.equal(voice.voice.delivery,'voice');assert.equal(text.voice.delivery,'text');assert.notEqual(voice.voice.instructions,text.voice.instructions);
});
