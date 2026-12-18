import { type Model, type FlowNode, type FlowEdge, validate, topological } from './model.ts'
export interface NodeMetrics { incoming:number; processed:number; dropped:number; capacity:number; cpu:number; memoryMb:number; backlog:number; latencyMs:number; health:'idle'|'ok'|'warning'|'critical'; bottleneck:'cpu'|'memory'|'limit'|'unbounded'|'disabled' }
export interface Advice { nodeId:string; code:'scale'|'memory'|'limit'|'queue'|'disabled'|'cache'|'disconnected' }
export interface Result { offered:number; completed:number; failed:number; backlog:number; latencyMs:number; node:Record<string,NodeMetrics>; edge:Record<string,number>; advice:Advice[]; issues:string[] }
export const emptyResult=():Result=>({offered:0,completed:0,failed:0,backlog:0,latencyMs:0,node:{},edge:{},advice:[],issues:[]})
export function simulate(m:Model, previous:Record<string,number>={},seconds=1):Result {
 const r=emptyResult();r.issues=validate(m); if(r.issues.length)return r
 const delta=Math.min(10,Math.max(.01,Number.isFinite(seconds)?seconds:1))
 const totalWeight=m.workload.endpoints.reduce((a,e)=>a+e.weight,0)
 const calls=m.workload.endpoints.reduce((a,e)=>a+e.weight*e.calls,0)/totalWeight
 const complexity=m.workload.endpoints.reduce((a,e)=>a+e.weight*e.calls*e.complexity,0)/(totalWeight*calls)
 r.offered=m.workload.users*m.workload.interactions*calls
 const arrivals=new Map<string,number>(), timeSum=new Map<string,number>()
 const order=topological(m)!;const out=new Map<string,FlowEdge[]>()
 for(const e of m.edges){out.set(e.source,[...(out.get(e.source)??[]),e]);r.edge[e.id]=0}
 let completedTime=0
 function finish(rate:number,ms:number){r.completed+=rate;completedTime+=rate*ms}
 function send(edges:FlowEdge[],rate:number,ms:number){
  const weight=edges.reduce((a,e)=>a+e.data.weight,0)
  if(!edges.length){finish(rate,ms);return}
  for(const e of edges){const value=rate*e.data.weight/weight;r.edge[e.id]=value;arrivals.set(e.target,(arrivals.get(e.target)??0)+value);timeSum.set(e.target,(timeSum.get(e.target)??0)+value*(ms+e.data.networkMs))}
 }
 for(const n of order){
  const c=n.data.config,kind=n.data.kind, resource=c.inherit?m.resources:c.resources
  const incoming=kind==='source'?r.offered:arrivals.get(n.id)??0
  const priorTime=incoming>0?(timeSum.get(n.id)??0)/incoming:0
  const cpuCost=c.cpuMs*(kind==='api'?complexity:1)
  const cpuCap=cpuCost>0?resource.cores*1000/cpuCost:Infinity
  const memoryCap=c.baseMb>resource.memoryMb?0:c.requestMb>0&&c.serviceMs>0?Math.max(0,resource.memoryMb-c.baseMb)/(c.requestMb*c.serviceMs/1000):Infinity
  const limit=c.limitRps>0?c.limitRps:Infinity
  let capacity=c.enabled?Math.min(cpuCap,memoryCap,limit):0
  if(kind==='source'||kind==='sink')capacity=c.enabled?Infinity:0
  const validPrevious=Number.isFinite(previous[n.id])?Math.max(0,Math.min(c.queueLimit,previous[n.id]!)):0
  const available=incoming+(kind==='queue'?validPrevious/delta:0)
  const processed=Math.min(available,capacity)
  const excess=Math.max(0,available-processed)
  const backlog=kind==='queue'&&c.enabled?Math.min(c.queueLimit,excess*delta):0
  const dropped=Math.max(0,excess-backlog/delta)
  const utilization=Number.isFinite(capacity)?capacity>0?available/capacity:available>0?Infinity:0:0
  const cpu=(kind==='source'||kind==='sink')?0:Math.min(100,processed*cpuCost/(resource.cores*1000)*100)
  const memoryMb=(kind==='source'||kind==='sink')?0:c.baseMb+processed*c.serviceMs/1000*c.requestMb
  const health=available===0?'idle':dropped>1e-8||utilization>1||backlog>0?'critical':utilization>.7?'warning':'ok'
  const bottleneck=!c.enabled?'disabled':!Number.isFinite(capacity)?'unbounded':capacity===memoryCap?'memory':capacity===cpuCap?'cpu':'limit'
  const latencyMs=c.serviceMs+(kind==='queue'&&processed>0?validPrevious/processed*1000:0)
  r.node[n.id]={incoming,processed,dropped,capacity,cpu,memoryMb,backlog,latencyMs,health,bottleneck}
  r.failed+=dropped;r.backlog+=backlog
  if(available>0&&health!=='ok'&&health!=='idle'){
    r.advice.push({nodeId:n.id,code:!c.enabled?'disabled':kind==='queue'?'queue':bottleneck==='memory'?'memory':bottleneck==='limit'?'limit':'scale'})
  }
  const links=out.get(n.id)??[]
  if(kind==='source'&&!links.length){r.advice.push({nodeId:n.id,code:'disconnected'});r.failed+=processed;continue}
  if(kind==='cache'||kind==='cdn'){
   const hit=processed*c.hitRate/100
   send(links.filter(e=>e.data.route==='hit'),hit,priorTime+latencyMs)
   send(links.filter(e=>e.data.route==='miss'||e.data.route==='all'),processed-hit,priorTime+latencyMs)
  }else send(links,processed,priorTime+latencyMs)
 }
 r.latencyMs=r.completed?completedTime/r.completed:0
 return r
}
export function backlogOf(r:Result):Record<string,number>{return Object.fromEntries(Object.entries(r.node).map(([id,n])=>[id,n.backlog]))}
