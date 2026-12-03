"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),source=path.join(root,'scripts/skills/whale-plugin-author');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'whale-skill-中文 空格-'));
const skill=path.join(temp,'installed-skill');fs.cpSync(source,skill,{recursive:true});
const cli=path.join(skill,'scripts/author.js');let checks=0;
for (const file of ['SKILL.md', ...fs.readdirSync(path.join(skill, 'references')).filter(name => name.endsWith('.md')).map(name => 'references/' + name)]) {
 const markdown = fs.readFileSync(path.join(skill, file), 'utf8').replace(/```[\s\S]*?```/g, '');
 for (const [, link] of markdown.matchAll(/!?\[[^\]]*\]\(([^\s)]+)\)/g)) {
  const target = link.split('#')[0];
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
  const resolved = path.resolve(skill, path.dirname(file), decodeURIComponent(target));
  assert.ok(resolved.startsWith(skill + path.sep) && fs.existsSync(resolved), `${file}: standalone link ${link}`); checks++;
 }
}

function run(file,args=[],ok=true){const r=cp.spawnSync(process.execPath,[file,...args],{encoding:'utf8',cwd:temp,timeout:15000});assert.equal(r.status===0,ok,`${file} ${args.join(' ')}\n${r.stdout}\n${r.stderr}`);checks++;return r;}
const select=require(path.join(skill,'scripts/select-level')).select;
for(const [spec,level] of [[{kind:'theme'},0],[{kind:'integer-tool'},1],[{kind:'text-tool'},2],[{kind:'agent-tool'},2],[{kind:'agent-tool-node',systemNeeds:['network']},4],[{kind:'chat',providers:['chat.prompt@1']},3],[{kind:'chat',providers:['chat.pre_reply@1']},3],[{kind:'text-tool',systemNeeds:['network']},4],[{kind:'text-tool',calls:['status.read@1']},4]]){assert.equal(select(spec).level,level);checks++;}
assert.deepEqual(select({kind:'agent-tool'}).required.providers,['agent.tool@1']);assert.throws(()=>select({kind:'agent-tool',systemNeeds:['network']}));checks+=2;
assert.deepEqual(select({kind:'agent-tool-node',systemNeeds:['network']}).required.providers,['agent.tool@1']);assert.equal(select({kind:'agent-tool-node',calls:['status.read@1']}).level,4);checks+=2;
assert.equal(select({kind:'text-tool',unsupportedNeeds:['custom launcher sidebar']}).needsSourceInvestigation,true);
assert.equal(select({kind:'text-tool',calls:['message.submit@1']}).needsSourceInvestigation,true);
const optional=select({kind:'text-tool',optional:{systemNeeds:['network']}});assert.equal(optional.level,2);assert.equal(optional.withOptional.level,4);assert.equal(optional.optionalTradeoff,true);
assert.throws(()=>select({kind:'chat'}));assert.throws(()=>select({kind:'text-tool',compilerMissing:true}));
for(let level=0;level<=4;level++){
 const project=path.join(temp,'level-'+level);run(cli,['init',project,String(level)]);run(cli,['init',project,String(level)],false);
 const marketFile=path.join(project,'market.json'),marketConfig=JSON.parse(fs.readFileSync(marketFile,'utf8'));
 assert.equal(marketConfig.readme,'README.md');assert.deepEqual(marketConfig.images,[]);checks+=2;
 if(level>0&&level<4)run(path.join(project,'build.js'));
 run(path.join(project,'test.js'));
 for(const command of ['validate','test','market-check'])run(cli,[command,project]);
 const zip=path.join(temp,'level-'+level+'.zip');run(cli,['pack',project,'--out',zip]);run(cli,['pack',project,'--out',zip],false);run(cli,['validate',zip]);
 const trial=JSON.parse(run(cli,['trial',zip]).stdout);assert.equal(trial.executed,false);assert.equal(trial.installed,false);
 // Differential check: pinned market validation and host pure validation both accept all levels.
 const upstream=path.join(root,'..','whale_gril','scripts/plugin-cli.js');if(fs.existsSync(upstream))run(upstream,['test',project]);
}
const agentProject=path.join(temp,'agent-tool-sample');
const agentInit=JSON.parse(run(cli,['init',agentProject,'agent-tool']).stdout);assert.equal(agentInit.level,2);assert.equal(agentInit.kind,'agent-tool');checks+=2;
const agentMarketFile=path.join(agentProject,'market.json'),agentMarket=JSON.parse(fs.readFileSync(agentMarketFile,'utf8'));
assert.equal(agentMarket.readme,'README.md');assert.deepEqual(agentMarket.images,[]);checks+=2;
run(path.join(agentProject,'build.js'));run(path.join(agentProject,'test.js'));
for(const command of ['validate','test','market-check'])run(cli,[command,agentProject]);
const agentManifestPath=path.join(agentProject,'plugin.json'),agentOriginal=fs.readFileSync(agentManifestPath),agentManifest=JSON.parse(agentOriginal);
assert.equal(agentManifest.provides['agent.tool@1'].scope,'agent');assert.equal(agentManifest.calls.length,0);checks+=2;
function badAgent(change){fs.writeFileSync(agentManifestPath,JSON.stringify(change));run(cli,['validate',agentProject],false);run(cli,['market-check',agentProject],false);fs.writeFileSync(agentManifestPath,agentOriginal);}
badAgent({...agentManifest,calls:['status.read@1']});badAgent({...agentManifest,dataAccess:['chat.history']});badAgent({...agentManifest,compat:'api3'});
const agentZip=path.join(temp,'agent-tool.zip');run(cli,['pack',agentProject,'--out',agentZip]);run(cli,['validate',agentZip]);
const nodeAgentProject=path.join(temp,'agent-tool-node-sample');
const nodeAgentInit=JSON.parse(run(cli,['init',nodeAgentProject,'agent-tool-node']).stdout);assert.equal(nodeAgentInit.level,4);assert.equal(nodeAgentInit.kind,'agent-tool-node');checks+=2;
run(path.join(nodeAgentProject,'test.js'));
for(const command of ['validate','test','market-check'])run(cli,[command,nodeAgentProject]);
const nodeAgentManifest=JSON.parse(fs.readFileSync(path.join(nodeAgentProject,'plugin.json'),'utf8'));
assert.equal(nodeAgentManifest.provides['agent.tool@1'].scope,'agent');assert.equal(nodeAgentManifest.calls.length,0);assert.equal(nodeAgentManifest.settingsSchema.properties.allowAgentQueries.type,'boolean');checks+=3;
const nodeAgentZip=path.join(temp,'agent-tool-node.zip');run(cli,['pack',nodeAgentProject,'--out',nodeAgentZip]);run(cli,['validate',nodeAgentZip]);
const donationProject=path.join(temp,'level-1'),donationMarketFile=path.join(donationProject,'market.json');
const donationMarketOriginal=fs.readFileSync(donationMarketFile),donationMarket=JSON.parse(donationMarketOriginal);
donationMarket.donation={afdian:'https://afdian.com/a/test-author'};fs.writeFileSync(donationMarketFile,JSON.stringify(donationMarket));
run(cli,['market-check',donationProject]);
donationMarket.donation={afdian:'https://example.com/donate'};fs.writeFileSync(donationMarketFile,JSON.stringify(donationMarket));
run(cli,['market-check',donationProject],false);fs.writeFileSync(donationMarketFile,donationMarketOriginal);
const hostSelect=select({kind:'agent-tool'});assert.equal(hostSelect.level,2);
const wasm=require(path.join(skill,'scripts/lib/unifiedWasm'));
const protocol=require(path.join(skill,'scripts/lib/pluginProtocol'));
for(const level of [1,2,3]){
 const module=wasm.compileRestricted(fs.readFileSync(path.join(temp,'level-'+level,'plugin.wasm')),level);
 const cap=level===3?'chat.pre_reply@1':'tool.run@1';
 const out=wasm.executeRestricted(module,level,cap,level===3?{message:{text:'中文'}}:'中文',{},undefined,{});
 if(level===1)assert.equal(out,6);if(level===2)assert.equal(out,'中文');
 if(level===3)assert.equal(protocol.validateSchemaValue(out,protocol.registry.schemas['chat.pre_reply.output@1']),true);
 checks++;
}
for(const name of ['host-tool','scheduled-task']){const project=path.join(temp,name);fs.cpSync(path.join(skill,'assets/templates',name),project,{recursive:true});run(path.join(project,'test.js'));run(cli,['test',project]);run(cli,['market-check',project]);}
const project=path.join(temp,'level-4'), mf=path.join(project,'plugin.json'), original=fs.readFileSync(mf),manifest=JSON.parse(original);
function bad(change){fs.writeFileSync(mf,JSON.stringify(change));run(cli,['test',project],false);fs.writeFileSync(mf,original);}
bad({...manifest,level:3});bad({...manifest,bogus:true});bad({...manifest,calls:['unknown@1']});bad({...manifest,provides:{'tool.run@1':{mode:'replace',scope:'all'}}});bad({...manifest,runtime:'wasm-restricted'});
fs.writeFileSync(mf,original.toString().replace('"level": 4','"level":4,"level":4'));run(cli,['validate',project],false);fs.writeFileSync(mf,original);
const code=path.join(project,'plugin.js');fs.writeFileSync(code,`require('node:fs').writeFileSync(${JSON.stringify(path.join(temp,'executed-marker'))},'BAD');exports.providers={};`);
for(const cmd of ['validate','test','trial'])run(cli,[cmd,project]);assert.equal(fs.existsSync(path.join(temp,'executed-marker')),false);
// Invalid ZIP names, duplicate entries, CRC/central mismatches and truncation are rejected.
const core=require(path.join(skill,'scripts/lib/host-cli'));
const good=fs.readFileSync(path.join(temp,'level-4.zip'));
const corruptName=Buffer.from(good);corruptName[corruptName.indexOf(Buffer.from('plugin.js'))]=0x2f;
const corruptCrc=Buffer.from(good);corruptCrc[14]^=1;
const corruptCount=Buffer.from(good);corruptCount.writeUInt16LE(3,corruptCount.length-12);
for(const data of [good.subarray(0,good.length-1),corruptName,corruptCrc,corruptCount]){
 const file=path.join(temp,'bad-'+checks+'.zip');fs.writeFileSync(file,data);run(cli,['validate',file],false);
}
const theme=path.join(temp,'level-0','theme.json'),t=JSON.parse(fs.readFileSync(theme));t.colors.text='#ffffff';t.colors.background='#ffffff';fs.writeFileSync(theme,JSON.stringify(t));run(cli,['market-check',path.dirname(theme)],false);
const badWasm=path.join(temp,'level-2','plugin.wasm');fs.writeFileSync(badWasm,Buffer.from('not wasm'));run(cli,['validate',path.dirname(badWasm)],false);
console.log(JSON.stringify({ok:true,checks,isolatedCopy:skill,artifactsRetained:temp,independentAI:false}));
