import {dependencyMode,hasAppDependency,type FlowNode,type FlowEdge} from './model.ts'
import {readMethod,defaultReplica,defaultShard,hashShard} from './resilience-model.ts'
type Operation={method:string;path:string;shardKey?:string}
/** Structural, instantaneous probe of an eligible route. Not a live network probe. Memoized on the DAG. */
export function dependencyHealthy(root:FlowNode,operation:Operation,nodes:Map<string,FlowNode>,out:Map<string,FlowEdge[]>,nodeAvailable:(n:FlowNode)=>boolean,edgeAvailable:(e:FlowEdge)=>boolean,cache:'configured'|'warm'|'cold'='configured'):boolean{
 const memo=new Map<string,boolean>()
 function visit(n:FlowNode):boolean{
  if(memo.has(n.id))return memo.get(n.id)!
  let links=out.get(n.id)??[]
  const c=n.data.config,k=n.data.kind
  if(!nodeAvailable(n))return false
  if(hasAppDependency(n)&&dependencyMode(n,links)!=='required')return true
  if(k==='cache'||k==='cdn'){
   // A miss must be supportable; only a fully-hit configured read can bypass it.
   if(readMethod(operation.method)&&(cache==='warm'||cache==='configured'&&c.hitRate===100))return true
   links=links.filter(e=>e.data.route!=='hit')
  }else if(k==='apiGateway'){
   const exact=links.filter(e=>!e.data.fallback&&['*',operation.method].includes(e.data.method??'*')&&['*',operation.path].includes(e.data.path??'*'))
   const score=(e:FlowEdge)=>(e.data.path&&e.data.path!=='*'?2:0)+(e.data.method&&e.data.method!=='*'?1:0)
   links=exact.length?exact.filter(e=>score(e)===Math.max(...exact.map(score))):links.filter(e=>e.data.fallback)
  }else if(k==='replicaRouter'){
   const conf=c.replica??defaultReplica(),primary=links.filter(e=>e.data.replicaRole==='primary')
   const replicas=links.filter(e=>e.data.replicaRole==='replica'&&(e.data.lagMs??0)<=conf.maxLagMs)
   links=readMethod(operation.method)?[...replicas,...(conf.readFallback?primary:[])]:primary
  }else if(k==='shardRouter'){
   const count=(c.shard??defaultShard()).count
   if(operation.shardKey)links=links.filter(e=>e.data.shardIndex===hashShard(operation.shardKey!,count))
   else {const ready=new Set(links.filter(e=>edgeAvailable(e)&&visit(nodes.get(e.target)!)).map(e=>e.data.shardIndex));return Array.from({length:count},(_,i)=>i).every(i=>ready.has(i))}
  }
  const terminal=['database','storage','sink'].includes(k)
  const ok=links.length?links.some(e=>edgeAvailable(e)&&visit(nodes.get(e.target)!)):terminal
  memo.set(n.id,ok);return ok
 }
 return visit(root)
}
