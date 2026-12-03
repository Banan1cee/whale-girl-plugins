"use strict";
const registry=require('./lib/pluginProtocolRegistry.json');
function select(spec){
 if(!spec||typeof spec!=='object'||Array.isArray(spec))throw new Error('Requirement object required');
 const allowed=['kind','providers','calls','systemNeeds','unsupportedNeeds','optional'];
 for(const key of Object.keys(spec))if(!allowed.includes(key))throw new Error('Unknown requirement key: '+key);
 const floor={theme:0,'integer-tool':1,'text-tool':2,'agent-tool':2,'agent-tool-node':4,chat:3}[spec.kind];
 if(floor===undefined)throw new Error('kind must be theme/integer-tool/text-tool/agent-tool/agent-tool-node/chat; clarify intent first');
 const providers=spec.providers??(spec.kind==='agent-tool'||spec.kind==='agent-tool-node'?['agent.tool@1']:floor===0?[]:floor<3?['tool.run@1']:[]),calls=spec.calls??[],system=spec.systemNeeds??[],missing=spec.unsupportedNeeds??[];
 for(const [name,list] of Object.entries({providers,calls,system,missing}))if(!Array.isArray(list)||list.some(x=>typeof x!=='string'))throw new Error(name+' must be string array');
 if(system.some(x=>!['network','files','process'].includes(x)))throw new Error('Unknown system need; use unsupportedNeeds for a public-contract gap');
 if(spec.kind==='theme'&&(providers.length||calls.length||system.length))throw new Error('Theme cannot execute; split or clarify requirement');
 if(spec.kind==='agent-tool'&&(providers.length!==1||providers[0]!=='agent.tool@1'||calls.length||system.length))throw new Error('Agent tools require only agent.tool@1 with no host calls or system access');
 if(spec.kind==='agent-tool-node'&&!providers.includes('agent.tool@1'))throw new Error('Node Agent tools require agent.tool@1; composed providers and calls still follow the registry');
 if(spec.kind==='chat'&&!providers.length)throw new Error('Choose actual chat extension point first');
 const gaps=[...missing,...providers.filter(x=>!registry.providers[x]),...calls.filter(x=>!registry.calls[x]||registry.calls[x].enabled===false)];
 let level=null;
 if(!gaps.length){for(let n=floor;n<=4;n++){const p=registry.levels[n];if((!system.length||n===4)&&providers.every(x=>p.providers.includes(x))&&calls.every(x=>p.calls.includes(x))){level=n;break;}}}
 const result={level,needsSourceInvestigation:level===null,fullSystemPermissions:level===4,required:{providers,calls,systemNeeds:system},gaps,
 reason:level===null?'Public contract insufficient; list gaps and investigate read-only. No host-edit authorization.':level===4?'Lower levels lack required Node-only provider/call/system facility.':'Lowest sufficient level; toolchain availability never changes it.'};
 if(spec.optional){
 if(typeof spec.optional!=='object'||Array.isArray(spec.optional)||Object.keys(spec.optional).some(k=>!['providers','calls','systemNeeds','unsupportedNeeds'].includes(k)))throw new Error('optional accepts only provider/call/system/gap arrays');const merged={...spec,optional:undefined};delete merged.optional;for(const k of ['providers','calls','systemNeeds','unsupportedNeeds'])merged[k]=[...(spec[k]??(k==='providers'?providers:[])),...(spec.optional[k]??[])];result.withOptional=select(merged);result.optionalTradeoff=result.withOptional.level!==level||result.withOptional.needsSourceInvestigation;}
 return result;
}
module.exports={select};
