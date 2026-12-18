import {dependencyMode,hasAppDependency,type Model} from './model.ts'
import type {Key} from '../locales/dict'
export interface Finding {nodeId:string;code:Key;severity:'review'|'warning'}
/** Structural advisory only. Misconfigured policies can be intentionally simulated. */
export function reviewArchitecture(m:Model):Finding[]{
 const out:Finding[]=[],source=m.nodes.find(n=>n.data.kind==='source')
 const reached=new Set<string>(source?[source.id]:[]),queue=source?[source.id]:[]
 for(let i=0;i<queue.length;i++)for(const edge of m.edges.filter(e=>e.source===queue[i]))if(!reached.has(edge.target)){reached.add(edge.target);queue.push(edge.target)}
 for(const n of m.nodes){
  const edges=m.edges.filter(e=>e.source===n.id),targets=new Set(edges.map(e=>e.target)),kind=n.data.kind
  const add=(code:Key,severity:Finding['severity']='review')=>out.push({nodeId:n.id,code,severity})
  if(source&&n.id!==source.id&&!reached.has(n.id))add('ruleUnreachable','warning')
  if(hasAppDependency(n)&&dependencyMode(n,edges)==='required'&&!edges.length)add('ruleRequiredDependency','warning')
  if(kind==='gateway'&&targets.size<2)add(targets.size===0?'ruleBalancerMissing':'ruleBalancerSingle')
  if(kind==='apiGateway'&&!targets.size)add('ruleGatewayMissing','warning')
  if(kind==='circuitBreaker'&&targets.size!==1)add('ruleBreakerTarget','warning')
  if(kind==='replicaRouter'){
   if(edges.filter(e=>e.data.replicaRole==='primary').length!==1)add('ruleUniquePrimary','warning')
   if(!edges.some(e=>e.data.replicaRole==='replica'))add('ruleNoReplicas')
   if(edges.some(e=>m.nodes.find(n=>n.id===e.target)?.data.kind!=='database'))add('ruleDatabaseTarget','warning')
  }
  if(kind==='shardRouter'){
   const count=n.data.config.shard?.count??2,indexes=edges.map(e=>e.data.shardIndex)
   if(indexes.length!==count||new Set(indexes).size!==count||indexes.some(i=>i===undefined||i>=count||i<0))add('ruleShardIndexes','warning')
   if(edges.some(e=>m.nodes.find(n=>n.id===e.target)?.data.kind!=='database'))add('ruleDatabaseTarget','warning')
  }
  if(kind==='source'&&edges.some(e=>['database','queue','storage'].includes(m.nodes.find(n=>n.id===e.target)?.data.kind??'')))add('ruleDirectData')
  if(['cache','cdn'].includes(kind)&&(!edges.length||!edges.some(e=>['miss','all'].includes(e.data.route))))add('ruleCacheMiss')
 }
 return out
}
