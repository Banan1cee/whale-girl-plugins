#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const core = require('./lib/host-cli');
const registry = require('./lib/pluginProtocolRegistry.json');
const ROOT = path.resolve(__dirname,'..');
function check(c,m) { if (!c) throw new Error(m); }
function run(file,args) { const r=spawnSync(file,args,{stdio:'inherit'}); check(!r.error && r.status===0, `${file} failed: ${r.error?.message || r.status}`); }
function main([cmd,target,...args]) {
 check(Number(process.versions.node.split('.')[0])>=18,'Node >=18 required');
 if(['--help','-h'].includes(cmd))return {commands:['doctor','select <requirements.json>','init <new-dir> <0..4|agent-tool|agent-tool-node>','validate/test/trial <dir-or-zip>','pack <dir> --out <new.zip>','market-check <dir>']};
 if(cmd==='select') {check(target&&args.length===0,'select <requirements.json>');return require('./select-level').select(JSON.parse(fs.readFileSync(target,'utf8')));}
 if(cmd==='doctor') {
  const tools={}; for(const name of ['node','python','clang','wasm-ld']) {const r=spawnSync(name,['--version'],{encoding:'utf8'});tools[name]=!r.error&&r.status===0;}
  return {ok:tools.node,tools,wasmReady:tools.node,cWasmToolchainAvailable:tools.clang&&tools['wasm-ld'],note:'Missing compiler is an environment issue; do not upgrade plugin level.'};
 }
 if(cmd==='init') {
  const agentTool=args[0]==='agent-tool',agentToolNode=args[0]==='agent-tool-node',level=agentTool?2:agentToolNode?4:Number(args[0]); check(args.length===1&&Number.isInteger(level)&&level>=0&&level<=4,'init <new-directory> <0..4|agent-tool|agent-tool-node>');
  const dest=path.resolve(target); check(!fs.existsSync(dest),'Destination exists; refusing overwrite');
  const id=path.basename(dest); check(/^[a-z][a-z0-9-]{0,47}$/.test(id)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id),'Directory basename must be a valid plugin id');
  fs.cpSync(path.join(ROOT,'assets/templates',agentTool?'agent-tool':agentToolNode?'agent-tool-node':String(level)),dest,{recursive:true,errorOnExist:true,force:false});
  const mf=path.join(dest,'plugin.json'), m=JSON.parse(fs.readFileSync(mf,'utf8')); m.id=id;m.name=id;fs.writeFileSync(mf,JSON.stringify(m,null,2)+'\n');
  if(level===0) {const f=path.join(dest,'theme.json'),t=JSON.parse(fs.readFileSync(f));t.id=id;fs.writeFileSync(f,JSON.stringify(t,null,2)+'\n');}
  return {ok:true,directory:dest,level,...(agentTool?{kind:'agent-tool'}:agentToolNode?{kind:'agent-tool-node'}:{}),next:level>0&&level<4?'node build.js; node test.js':'node test.js'};
 }
 check(['validate','test','trial','pack','market-check'].includes(cmd),'Commands: doctor | init <new-dir> <0..4|agent-tool|agent-tool-node> | validate/test/trial <dir-or-zip> | pack <dir> --out <new.zip> | market-check <dir>');
 check(target,'Missing target');
 check(cmd==='pack' ? args.length===2&&args[0]==='--out' : args.length===0,'Unexpected arguments');
 const result=core.inspect(path.resolve(target),{syntax:cmd!=='validate',projectOnly:['pack','market-check'].includes(cmd)});
 if(cmd==='trial') return core.trial(result.manifest);
 if(cmd==='market-check') {run(process.env.PYTHON||'python',[path.join(__dirname,'market-check.py'),path.resolve(target)]); return {ok:true,officialReview:false,scope:'manifest, entry and display; no version-history or isolated gate'};}
 if(cmd==='pack') {const out=path.resolve(args[1]);check(out.endsWith('.zip'),'Output must end with .zip');const bytes=core.packZip(result.entries);fs.writeFileSync(out,bytes,{flag:'wx'});return {ok:true,file:out,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};}
 return {ok:true,id:result.manifest.id,executed:false,syntaxChecked:cmd==='test'};
}
if(require.main===module) {try {console.log(JSON.stringify(main(process.argv.slice(2)),null,2));} catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};
