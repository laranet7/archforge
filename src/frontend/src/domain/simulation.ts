import {dependencyHealthy} from './dependencies.ts'
import {faultEffects,defaultBreaker,defaultReplica,defaultShard,hashShard,readMethod,type FaultEvent,type BreakerPhase} from './resilience-model.ts'
import { type Model, type FlowNode, type FlowEdge, type Endpoint, validate, topological, hasAppDependency, dependencyMode } from './model.ts'
export type StatusCode=200|401|404|429|503
export type StatusCounts=Record<StatusCode,number>
export const counters=():StatusCounts=>({200:0,401:0,404:0,429:0,503:0})
export interface Traffic { id:string; method:string; path:string; client:string; valid:boolean; complexity:number; duration:number; rate:number; latency:number; shardKey?:string }
interface Cohort { count:number; until:number }
export interface BreakerRuntime {phase:BreakerPhase;badTicks:number;openUntil:number;observedErrorPct:number|null}
export interface SimulationState { clock:number; queues:Record<string,Traffic[]>; active:Record<string,Cohort[]>; breakers:Record<string,BreakerRuntime>; replication:Record<string,number> }
export const freshState=():SimulationState=>({clock:0,queues:{},active:{},breakers:{},replication:{}})
export interface NodeMetrics { incoming:number; processed:number; dropped:number; capacity:number; cpu:number; memoryMb:number; backlog:number; latencyMs:number; activeConnections:number; status:StatusCounts; health:'idle'|'ok'|'warning'|'critical'; bottleneck:'cpu'|'memory'|'limit'|'unbounded'|'disabled'|'fault'; faultIds:string[]; breakerPhase?:BreakerPhase; breakerNextPhase?:BreakerPhase; breakerErrorPct?:number|null; replicationDemand:number; replicationApplied:number }
export interface Advice { nodeId:string; code:'scale'|'memory'|'limit'|'queue'|'disabled'|'cache'|'disconnected' }
export type TraceStage='arrive'|'process'|'queue'|'edge'|'reject'|'complete'
export type RejectReason='capacity'|'disabled'|'nodeFault'|'edgeFault'|'auth'|'route'|'quota'|'breakerOpen'|'breakerProbe'|'missingDependency'|'replicaUnavailable'|'shardUnavailable'
export interface TraceEvent {stage:TraceStage;nodeId:string;edgeId?:string;rate:number;code?:StatusCode;reason?:RejectReason;latencyMs?:number}
export interface Trace {endpointId:string;startSec:number;offered:number;completed:number;failed:number;backlog:number;events:TraceEvent[];truncated:boolean}
export interface Result { offered:number; completed:number; failed:number; backlog:number; latencyMs:number; node:Record<string,NodeMetrics>; edge:Record<string,number>; edgeClasses:Record<string,Record<string,number>>; edgeActive:Record<string,number>; edgeAttempt:Record<string,number>; edgeDropped:Record<string,number>; edgeDroppedClasses:Record<string,Record<string,number>>; edgeFaults:Record<string,string[]>; edgeReplication:Record<string,number>; edgeReplayApplied:Record<string,number>; activeFaults:FaultEvent[]; startSec:number; trace?:Trace; status:StatusCounts; advice:Advice[]; issues:string[]; state:SimulationState }
export const emptyResult=():Result=>({offered:0,completed:0,failed:0,backlog:0,latencyMs:0,node:{},edge:{},edgeClasses:{},edgeActive:{},edgeAttempt:{},edgeDropped:{},edgeDroppedClasses:{},edgeFaults:{},edgeReplication:{},edgeReplayApplied:{},activeFaults:[],startSec:0,status:counters(),advice:[],issues:[],state:freshState()})
const epsilon=1e-9
const sum=(traffic:Traffic[])=>traffic.reduce((a,b)=>a+b.rate,0)
const average=(traffic:Traffic[],fn:(item:Traffic)=>number)=>sum(traffic)>0?traffic.reduce((a,b)=>a+b.rate*fn(b),0)/sum(traffic):0
const scale=(traffic:Traffic[],factor:number)=>traffic.map(b=>({...b,rate:b.rate*factor})).filter(b=>b.rate>epsilon)
function merge(traffic:Traffic[]):Traffic[]{
 const groups=new Map<string,Traffic>()
 for(const b of traffic){if(b.rate<=epsilon)continue;const k=b.id+'\0'+b.valid+'\0'+b.client+'\0'+b.method+'\0'+b.path+'\0'+b.complexity+'\0'+b.duration+'\0'+(b.shardKey??'');const old=groups.get(k);if(old){old.latency=(old.latency*old.rate+b.latency*b.rate)/(old.rate+b.rate);old.rate+=b.rate}else groups.set(k,{...b})}
 return [...groups.values()]
}
const durationMs=(n:FlowNode,b:Traffic)=>n.data.config.serviceMs*(['api','worker'].includes(n.data.kind)?b.duration:1)
const makeTraffic=(ep:Endpoint,rate:number):Traffic[]=>{
 const base={id:ep.id,method:ep.method,path:ep.path,client:ep.client??'Web',complexity:ep.complexity,duration:ep.durationFactor??1,shardKey:ep.shardKey??'',latency:0}
 const valid=(ep.credentialsPct??100)/100
 return [{...base,valid:true,rate:rate*valid},{...base,valid:false,rate:rate*(1-valid)}].filter(b=>b.rate>epsilon)
}
function routing(links:FlowEdge[],b:Traffic):FlowEdge[]{
 const candidates=links.filter(e=>!e.data.fallback&&(e.data.method===undefined||e.data.method==='*'||e.data.method===b.method)&&(e.data.path===undefined||e.data.path==='*'||e.data.path===b.path))
 if(!candidates.length)return links.filter(e=>e.data.fallback)
 const score=(e:FlowEdge)=>(e.data.path&&e.data.path!=='*'?2:0)+(e.data.method&&e.data.method!=='*'?1:0)
 const max=Math.max(...candidates.map(score));return candidates.filter(e=>score(e)===max)
}
function applyPolicy(traffic:Traffic[],limit:number,scope:'global'|'client'):{admitted:Traffic[];rejected:number}{
 if(limit<=0)return {admitted:traffic,rejected:0}
 const groups=new Map<string,Traffic[]>()
 for(const batch of traffic){const key=scope==='client'?batch.client:'*';const g=groups.get(key)??[];g.push(batch);groups.set(key,g)}
 const admitted:Traffic[]=[];let rejected=0
 for(const g of groups.values()){const total=sum(g);const allowed=Math.min(total,limit);admitted.push(...scale(g,total>0?allowed/total:0));rejected+=total-allowed}
 return {admitted,rejected}
}
export function simulate(m:Model, previous:SimulationState|Record<string,number>={},seconds=1,traceEndpointId?:string,offline?:{nodes:ReadonlySet<string>;edges:ReadonlySet<string>}):Result{
 const r=emptyResult();r.issues=validate(m);if(r.issues.length)return r
 const delta=Math.min(10,Math.max(.01,Number.isFinite(seconds)?seconds:1))
 const prior=('clock' in previous&&typeof previous.clock==='number'&&'queues' in previous&&'active' in previous)?previous as SimulationState:null
 const clock=prior?.clock??0;r.state.clock=clock+delta;r.startSec=clock
 const effects=faultEffects(m.faults??[],clock);r.activeFaults=effects.active
 const nodeAvailable=(n:FlowNode)=>!offline?.nodes.has(n.id)&&n.data.config.enabled&&(n.data.config.healthy??true)&&!effects.nodes.get(n.id)?.outage&&effects.nodes.get(n.id)?.capacityFactor!==0
 const usableEdge=(e:FlowEdge)=>!offline?.edges.has(e.id)&&!effects.edges.get(e.id)?.outage&&effects.edges.get(e.id)?.lossFactor!==0
 const serviceMs=(n:FlowNode,b:Traffic)=>durationMs(n,b)+(effects.nodes.get(n.id)?.latencyMs??0)
 const trace=traceEndpointId&&m.workload.endpoints.some(ep=>ep.id===traceEndpointId)?{endpointId:traceEndpointId,startSec:clock,offered:0,completed:0,failed:0,backlog:0,events:[] as TraceEvent[],truncated:false}:undefined
 if(trace)r.trace=trace
 const traceMap=new Map<string,TraceEvent>()
 const selectedRate=(batches:Traffic[])=>trace?batches.reduce((total,b)=>total+(b.id===trace.endpointId?b.rate:0),0):0
 function record(stage:TraceStage,nodeId:string,rate:number,edgeId?:string,code?:StatusCode,reason?:RejectReason,latencyMs?:number){
  if(!trace||rate<=epsilon)return
  const key=[stage,nodeId,edgeId??'',code??'',reason??''].join('|'),existing=traceMap.get(key)
  if(existing){if(latencyMs!==undefined)existing.latencyMs=((existing.latencyMs??0)*existing.rate+latencyMs*rate)/(existing.rate+rate);existing.rate+=rate;return}
  if(trace.events.length>=600){trace.truncated=true;return}
  const event:TraceEvent={stage,nodeId,rate,...(edgeId?{edgeId}:{}),...(code?{code}:{}),...(reason?{reason}:{}),...(latencyMs!==undefined?{latencyMs}:{})};traceMap.set(key,event);trace.events.push(event)
 }
 const oldBacklog=prior?{}:previous as Record<string,number>
 const totalWeight=m.workload.endpoints.reduce((a,e)=>a+e.weight,0)
 const traffic=m.workload.endpoints.flatMap(ep=>makeTraffic(ep,m.workload.users*m.workload.interactions*ep.weight*ep.calls/totalWeight))
 r.offered=sum(traffic);if(trace)trace.offered=selectedRate(traffic)
 const arrivals=new Map<string,Traffic[]>(), order=topological(m)!,out=new Map<string,FlowEdge[]>(), byId=new Map(m.nodes.map(n=>[n.id,n]))
 const targetConnections=new Map<string,number>()
 const replayByNode=new Map<string,number>(),replayEdgesByNode=new Map<string,FlowEdge[]>(),primaryWrites=new Map<string,number>()
 const breakerChecks:{node:FlowNode;edge:FlowEdge;runtime:BreakerRuntime;stats:NodeMetrics}[]=[]
 for(const e of m.edges){
  out.set(e.source,[...(out.get(e.source)??[]),e]);r.edge[e.id]=0;r.edgeClasses[e.id]={};r.edgeActive[e.id]=0;r.edgeAttempt[e.id]=0;r.edgeDropped[e.id]=0;r.edgeDroppedClasses[e.id]={};r.edgeFaults[e.id]=effects.edges.get(e.id)?.ids??[]
  const demand=prior?.replication?.[e.id]??0;r.edgeReplication[e.id]=demand;r.edgeReplayApplied[e.id]=0
  if(demand>0){replayByNode.set(e.target,(replayByNode.get(e.target)??0)+demand);replayEdgesByNode.set(e.target,[...(replayEdgesByNode.get(e.target)??[]),e])}
 }
 let completedTime=0
 function finish(nodeId:string,b:Traffic){r.completed+=b.rate;r.status[200]+=b.rate;completedTime+=b.rate*b.latency;if(trace&&b.id===trace.endpointId){trace.completed+=b.rate;record('complete',nodeId,b.rate,undefined,200,undefined,b.latency)}}
 function reject(nodeId:string,stats:NodeMetrics,code:401|404|429|503,rate:number,reason:RejectReason,traceRate=0,edgeId?:string){
  if(rate<=epsilon)return;stats.status[code]+=rate;r.status[code]+=rate;stats.dropped+=rate;r.failed+=rate
  if(code===503)stats.health='critical'
  if(trace&&traceRate>0){trace.failed+=traceRate;record('reject',nodeId,traceRate,edgeId,code,reason)}
 }
 function transmit(e:FlowEdge,b:Traffic,rate:number):number{
  if(rate<=epsilon)return 0
  r.edgeAttempt[e.id]=(r.edgeAttempt[e.id]??0)+rate
  const effect=effects.edges.get(e.id)
  const delivered=rate*(offline?.edges.has(e.id)||effect?.outage?0:effect?.lossFactor??1),lost=rate-delivered
  if(lost>epsilon){r.edgeDropped[e.id]=(r.edgeDropped[e.id]??0)+lost;r.edgeDroppedClasses[e.id]![b.id]=(r.edgeDroppedClasses[e.id]![b.id]??0)+lost;reject(e.source,r.node[e.source]!,503,lost,'edgeFault',trace?.endpointId===b.id?lost:0,e.id)}
  if(delivered<=epsilon)return 0
  const latency=e.data.networkMs+(effect?.latencyMs??0)
  r.edge[e.id]=(r.edge[e.id]??0)+delivered;r.edgeClasses[e.id]![b.id]=(r.edgeClasses[e.id]![b.id]??0)+delivered
  const target=arrivals.get(e.target)??[];target.push({...b,rate:delivered,latency:b.latency+latency});arrivals.set(e.target,target)
  if(trace?.endpointId===b.id)record('edge',e.source,delivered,e.id,undefined,undefined,latency)
  if(byId.get(e.source)?.data.kind==='replicaRouter'&&e.data.replicaRole==='primary'&&!readMethod(b.method))primaryWrites.set(e.id,(primaryWrites.get(e.id)??0)+delivered)
  return delivered
 }
 function split(nodeId:string,links:FlowEdge[],b:Traffic,equal=false){
  if(!links.length){finish(nodeId,b);return}
  const total=equal?links.length:links.reduce((a,e)=>a+e.data.weight,0)
  for(const e of links)transmit(e,b,b.rate*(equal?1:e.data.weight)/total)
 }
 // Bounded deterministic fluid scheduler: 8 substeps, maximum 8 slices/class/substep.
 // Cohorts keep connections active for configured target service duration; no fake actual requests.
 function balance(node:FlowNode,links:FlowEdge[],batches:Traffic[],stats:NodeMetrics){
  const c=node.data.config
  const eligible=links.filter(e=>!(c.healthCheck??true)||(usableEdge(e)&&nodeAvailable(byId.get(e.target)!)))
  if(!eligible.length){const total=sum(batches);reject(node.id,stats,503,total,'missingDependency',selectedRate(batches));if(total>epsilon){stats.health='critical';r.advice.push({nodeId:node.id,code:'disconnected'})}return}
  const lists=new Map<string,Cohort[]>(eligible.map(e=>[e.id,(prior?.active[e.id]??[]).filter(x=>x.until>clock).map(x=>({...x}))]))
  const integral=new Map<string,number>(eligible.map(e=>[e.id,(lists.get(e.id)??[]).reduce((a,x)=>a+x.count*Math.min(delta,Math.max(0,x.until-clock)),0)]))
  const steps=8,step=delta/steps
  const countAt=(id:string,time:number)=>(lists.get(id)??[]).reduce((a,x)=>a+(x.until>time?x.count:0),0)
  function addConnection(e:FlowEdge,b:Traffic,rate:number,time:number){
   const delivered=transmit(e,b,rate/delta)*delta // rate here is request count allocated within this substep
   const target=byId.get(e.target)!
   const service=serviceMs(target,b)/1000
   const until=time+Math.max(0,service)
   if(service<=0||delivered<=epsilon)return
   integral.set(e.id,(integral.get(e.id)??0)+delivered*Math.min(service,Math.max(0,clock+delta-time)))
   const list=lists.get(e.id)!;const last=list.find(x=>Math.abs(x.until-until)<1e-6)
   if(last)last.count+=delivered;else list.push({count:delivered,until})
  }
  const strategy=c.strategy??'weightedRoundRobin'
  const healthByClass=new Map<string,FlowEdge[]>()
  for(let i=0;i<steps;i++){
   const time=clock+i*step+step/2
   for(const e of eligible)lists.set(e.id,lists.get(e.id)!.filter(x=>x.until>time))
   for(const b of batches){
    const amount=b.rate*step
    let choices=eligible
    if(c.healthCheck&&c.deepHealthCheck){const key=b.id;let found=healthByClass.get(key);if(!found){found=eligible.filter(e=>dependencyHealthy(byId.get(e.target)!,b,byId,out,nodeAvailable,usableEdge));healthByClass.set(key,found)}choices=found}
    if(!choices.length){reject(node.id,stats,503,amount/delta,'missingDependency',trace?.endpointId===b.id?amount/delta:0);continue}
    if(strategy==='leastConnections'){
     // In large workloads, distribute sub-batches; equal-load ties rotate via edge order.
     const slices=Math.min(8,Math.max(1,choices.length*2))
     for(let part=0;part<slices;part++){
      const start=(i+part)%choices.length;let chosen=choices[start]!
      for(let j=1;j<choices.length;j++){const candidate=choices[(start+j)%choices.length]!;if(countAt(candidate.id,time)<countAt(chosen.id,time)-epsilon)chosen=candidate}
      addConnection(chosen,b,amount/slices,time)
     }
    }else{
     const total=strategy==='roundRobin'?choices.length:choices.reduce((a,e)=>a+e.data.weight,0)
     for(const e of choices)addConnection(e,b,amount*(strategy==='roundRobin'?1:e.data.weight)/total,time)
    }
   }
  }
  for(const e of eligible){
   let list=lists.get(e.id)!.filter(x=>x.until>clock+delta).sort((a,b)=>a.until-b.until)
   // Bound retained state: merge nearest expiries if needed instead of growing indefinitely.
   while(list.length>64){const a=list.shift()!,b=list.shift()!,count=a.count+b.count;list.unshift({count,until:(a.until*a.count+b.until*b.count)/count})}
   r.state.active[e.id]=list
   const active=(integral.get(e.id)??0)/delta;r.edgeActive[e.id]=active;targetConnections.set(e.target,(targetConnections.get(e.target)??0)+active);stats.activeConnections+=active
  }
 }
 for(const n of order){
  const c=n.data.config,kind=n.data.kind,resource=c.inherit?m.resources:c.resources,effect=effects.nodes.get(n.id)
  const incomingTraffic=merge(kind==='source'?traffic:arrivals.get(n.id)??[]),incoming=sum(incomingTraffic)
  record('arrive',n.id,selectedRate(incomingTraffic))
  let queued:Traffic[]=[]
  if(kind==='queue'){
   if(prior)queued=(prior.queues[n.id]??[]).map(b=>({...b,rate:b.rate/delta}))
   else if(Number.isFinite(oldBacklog[n.id])){const count=Math.max(0,Math.min(c.queueLimit,oldBacklog[n.id]!));const mix=m.workload.endpoints.flatMap(ep=>makeTraffic(ep,ep.weight*ep.calls));queued=scale(mix,count/(Math.max(epsilon,sum(mix))*delta))}
  }
  const validPrevious=sum(queued)*delta,availableTraffic=merge([...incomingTraffic,...queued]),available=sum(availableTraffic)
  const cpuCost=c.cpuMs*(kind==='api'?(average(availableTraffic,b=>b.complexity)||1):1)
  const meanService=average(availableTraffic,b=>serviceMs(n,b))||c.serviceMs+(effect?.latencyMs??0)
  const cpuCap=cpuCost>0?resource.cores*1000/cpuCost:Infinity
  const memoryCap=c.baseMb>resource.memoryMb?0:c.requestMb>0&&meanService>0?Math.max(0,resource.memoryMb-c.baseMb)/(c.requestMb*meanService/1000):Infinity
  const limit=c.limitRps>0?c.limitRps:Infinity
  const configured=c.enabled&&(c.healthy??true),isEnabled=nodeAvailable(n)
  const nominal=(kind==='source'||kind==='sink')?Infinity:Math.min(cpuCap,memoryCap,limit)
  const factor=effect?.capacityFactor??1
  let capacity=isEnabled?(Number.isFinite(nominal)?nominal*factor:nominal):0
  // Synthetic replica replay consumes target capacity, never contributes HTTP traffic.
  const replicationDemand=kind==='database'?(replayByNode.get(n.id)??0):0
  const replayAvailable=(replayEdgesByNode.get(n.id)??[]).reduce((total,e)=>total+(usableEdge(e)?(r.edgeReplication[e.id]??0)*(effects.edges.get(e.id)?.lossFactor??1):0),0)
  const replicationApplied=Math.min(capacity,replayAvailable)
  for(const e of replayEdgesByNode.get(n.id)??[]){
   const share=usableEdge(e)?(r.edgeReplication[e.id]??0)*(effects.edges.get(e.id)?.lossFactor??1):0
   r.edgeReplayApplied[e.id]=replayAvailable>0?replicationApplied*share/replayAvailable:0
  }
  capacity=Math.max(0,capacity-replicationApplied)
  const processed=Math.min(available,capacity),excess=Math.max(0,available-processed)
  // A scheduled outage retains pre-existing messages (up to the declared queue max); new arrivals fail.
  const preserveQueue=kind==='queue'&&configured&&!isEnabled&&(!!effect||!!offline?.nodes.has(n.id))
  const backlog=kind==='queue'?(isEnabled?Math.min(c.queueLimit,excess*delta):preserveQueue?Math.min(c.queueLimit,validPrevious):0):0
  const dropped=Math.max(0,excess-backlog/delta)
  const retained=backlog>epsilon?(preserveQueue?scale(queued,backlog/Math.max(epsilon,sum(queued))):scale(availableTraffic,backlog/Math.max(epsilon,available))):[]
  if(retained.length)r.state.queues[n.id]=retained
  const utilization=Number.isFinite(capacity)?capacity>0?available/capacity:available>0?Infinity:0:0
  const cpu=(kind==='source'||kind==='sink')?0:Math.min(100,(processed+replicationApplied)*cpuCost/(resource.cores*1000)*100)
  const memoryMb=(kind==='source'||kind==='sink')?0:c.baseMb+(processed+replicationApplied)*meanService/1000*c.requestMb
  const health=!isEnabled||dropped>epsilon||utilization>1||backlog>0?'critical':available===0&&replicationDemand===0?'idle':utilization>.7?'warning':'ok'
  const bottleneck=!configured?'disabled':!isEnabled||factor<1?'fault':!Number.isFinite(nominal)?'unbounded':nominal===memoryCap?'memory':nominal===cpuCap?'cpu':'limit'
  const queueWait=kind==='queue'&&processed>0?validPrevious/processed*1000:0
  const stats:NodeMetrics={incoming,processed,dropped:0,capacity,cpu,memoryMb,backlog,latencyMs:meanService+queueWait,health,bottleneck,activeConnections:targetConnections.get(n.id)??0,status:counters(),faultIds:effect?.ids??[],replicationDemand,replicationApplied}
  r.node[n.id]=stats
  const admitted=scale(availableTraffic,available>0?processed/available:0).map(b=>({...b,latency:b.latency+serviceMs(n,b)+queueWait}))
  const selectedAdmitted=selectedRate(admitted),selectedRetained=selectedRate(retained),selectedDropped=Math.max(0,selectedRate(availableTraffic)-selectedAdmitted-selectedRetained/delta)
  reject(n.id,stats,503,dropped,!configured?'disabled':!isEnabled||effect?.capacityFactor!==undefined&&effect.capacityFactor<1?'nodeFault':'capacity',selectedDropped)
  r.backlog+=backlog
  if(trace){trace.backlog+=selectedRetained;record('queue',n.id,selectedRetained/delta);record('process',n.id,selectedAdmitted,undefined,undefined,undefined,average(admitted.filter(b=>b.id===trace.endpointId),b=>serviceMs(n,b)+queueWait))}
  if(available>0&&health!=='ok'&&health!=='idle')r.advice.push({nodeId:n.id,code:!isEnabled||bottleneck==='fault'?'disabled':kind==='queue'?'queue':bottleneck==='memory'?'memory':bottleneck==='limit'?'limit':'scale'})
  const links=out.get(n.id)??[]
  if((kind==='source'||hasAppDependency(n)&&dependencyMode(n,links)==='required'||kind==='rateLimiter'||kind==='queue')&&!links.length){r.advice.push({nodeId:n.id,code:'disconnected'});reject(n.id,stats,503,processed,'missingDependency',selectedAdmitted);continue}
  if(hasAppDependency(n)&&dependencyMode(n,links)==='local'){for(const b of admitted)finish(n.id,b);continue}
  if(hasAppDependency(n)&&dependencyMode(n,links)==='optional'){const fallback=links.filter(e=>usableEdge(e)&&nodeAvailable(byId.get(e.target)!));for(const b of admitted)split(n.id,fallback,b);continue}
  if(kind==='gateway'){balance(n,links,admitted,stats);continue}
  if(kind==='circuitBreaker'){
   const config=c.breaker??defaultBreaker(),runtime:BreakerRuntime={...(prior?.breakers?.[n.id]??{phase:'closed',badTicks:0,openUntil:0,observedErrorPct:null})}
   if(runtime.phase==='open'&&clock>=runtime.openUntil)runtime.phase='halfOpen'
   stats.breakerPhase=runtime.phase;stats.breakerErrorPct=runtime.observedErrorPct;r.state.breakers[n.id]=runtime
   if(links.length!==1){reject(n.id,stats,503,sum(admitted),'missingDependency',selectedAdmitted);stats.breakerNextPhase=runtime.phase;continue}
   if(runtime.phase==='open'){reject(n.id,stats,503,sum(admitted),'breakerOpen',selectedAdmitted);stats.breakerNextPhase=runtime.phase;continue}
   const allowed=runtime.phase==='halfOpen'?Math.min(sum(admitted),config.probeRps):sum(admitted)
   const admittedProbe=scale(admitted,sum(admitted)>0?allowed/sum(admitted):0)
   reject(n.id,stats,503,sum(admitted)-allowed,'breakerProbe',selectedAdmitted-selectedRate(admittedProbe))
   for(const b of admittedProbe)transmit(links[0]!,b,b.rate)
   breakerChecks.push({node:n,edge:links[0]!,runtime,stats});continue
  }
  if(kind==='replicaRouter'){
   const config=c.replica??defaultReplica()
   const dbLinks=links.filter(e=>byId.get(e.target)?.data.kind==='database')
   const primaries=dbLinks.filter(e=>e.data.replicaRole==='primary'),primary=primaries.length===1?primaries[0]:undefined
   const eligiblePrimary=primary&&usableEdge(primary)&&nodeAvailable(byId.get(primary.target)!)?primary:undefined
   const replicas=dbLinks.filter(e=>e.data.replicaRole==='replica'&&(e.data.lagMs??0)<=config.maxLagMs&&usableEdge(e)&&nodeAvailable(byId.get(e.target)!))
   for(const b of admitted){
    const choices=readMethod(b.method)?replicas.length?replicas:config.readFallback&&eligiblePrimary?[eligiblePrimary]:[]:eligiblePrimary?[eligiblePrimary]:[]
    if(!choices.length)reject(n.id,stats,503,b.rate,'replicaUnavailable',trace?.endpointId===b.id?b.rate:0)
    else split(n.id,choices,b)
   }
   continue
  }
  if(kind==='shardRouter'){
   const count=(c.shard??defaultShard()).count
   const shards=new Map<number,FlowEdge[]>()
   for(const e of links){if(byId.get(e.target)?.data.kind!=='database'||e.data.shardIndex===undefined||e.data.shardIndex>=count)continue;shards.set(e.data.shardIndex,[...(shards.get(e.data.shardIndex)??[]),e])}
   for(const b of admitted){
    const key=b.shardKey??'',indices=key?[hashShard(key,count)]:Array.from({length:count},(_,i)=>i),rate=b.rate/indices.length
    for(const index of indices){const targets=shards.get(index)??[];if(targets.length!==1)reject(n.id,stats,503,rate,'shardUnavailable',trace?.endpointId===b.id?rate:0);else transmit(targets[0]!,b,rate)}
   }
   continue
  }
  if(kind==='apiGateway'||kind==='rateLimiter'){
   let eligible=admitted
   if(kind==='apiGateway'&&c.authRequired){const invalid=eligible.filter(b=>!b.valid);reject(n.id,stats,401,sum(invalid),'auth',selectedRate(invalid));eligible=eligible.filter(b=>b.valid)}
   if(kind==='apiGateway'){
    const missing=eligible.filter(b=>!routing(links,b).length);reject(n.id,stats,404,sum(missing),'route',selectedRate(missing));eligible=eligible.filter(b=>routing(links,b).length)
   }
   const policy=applyPolicy(eligible,c.policyRps??0,c.rateScope??'global')
   reject(n.id,stats,429,policy.rejected,'quota',selectedRate(eligible)-selectedRate(policy.admitted))
   for(const b of policy.admitted)split(n.id,kind==='apiGateway'?routing(links,b):links,b)
   continue
  }
  if(kind==='cache'||kind==='cdn'){
   for(const b of admitted){
    const hitRate=readMethod(b.method)?c.hitRate/100:0,miss=b.rate*(1-hitRate),missLinks=links.filter(e=>e.data.route==='miss'||e.data.route==='all')
    split(n.id,links.filter(e=>e.data.route==='hit'),{...b,rate:b.rate*hitRate})
    if(missLinks.length)split(n.id,missLinks,{...b,rate:miss});else reject(n.id,stats,503,miss,'missingDependency',trace?.endpointId===b.id?miss:0)
   }
  }else for(const b of admitted)split(n.id,links,b)
 }
 for(const {node,edge,runtime,stats} of breakerChecks){
  const config=node.data.config.breaker??defaultBreaker(),attempt=r.edgeAttempt[edge.id]??0,lost=r.edgeDropped[edge.id]??0,target=r.node[edge.target]
  if(attempt>epsilon){
   // Direct target's aggregate 503 fraction; shared targets have aggregate (not per-caller) feedback.
   const directRatio=target&&target.incoming>epsilon?Math.min(1,target.status[503]/target.incoming):0
   const pct=Math.min(100,100*(lost+Math.max(0,attempt-lost)*directRatio)/attempt)
   runtime.observedErrorPct=pct;stats.breakerErrorPct=pct
   if(pct>=config.thresholdPct){
    runtime.badTicks++
    if(runtime.phase==='halfOpen'||runtime.badTicks>=config.badTicks){runtime.phase='open';runtime.openUntil=clock+delta+config.cooldownSec;runtime.badTicks=0}
   }else {runtime.badTicks=0;if(runtime.phase==='halfOpen')runtime.phase='closed'}
  }
  stats.breakerNextPhase=runtime.phase
 }
 // Accepted DB writes estimate next interval's asynchronous replay demand on every replica.
 for(const n of order.filter(n=>n.data.kind==='replicaRouter')){
  const links=out.get(n.id)??[],primary=links.filter(e=>e.data.replicaRole==='primary'&&byId.get(e.target)?.data.kind==='database')
  if(primary.length!==1)continue
  const p=primary[0]!,target=r.node[p.target],writes=primaryWrites.get(p.id)??0
  const accepted=target&&target.incoming>epsilon?writes*Math.min(1,target.processed/target.incoming):0
  const replay=accepted*(n.data.config.replica??defaultReplica()).replayFactor
  if(replay>epsilon)for(const e of links.filter(e=>e.data.replicaRole==='replica'&&byId.get(e.target)?.data.kind==='database'))r.state.replication[e.id]=replay
 }
 r.latencyMs=r.completed?completedTime/r.completed:0
 return r
}
export function backlogOf(r:Result):Record<string,number>{return Object.fromEntries(Object.entries(r.node).map(([id,n])=>[id,n.backlog]))}
export const trafficColor=(id:string)=>{const colors=['#70e3ed','#fbbf24','#c084fc','#34d399','#60a5fa','#fb923c','#f472b6','#a3e635'];let hash=0;for(const character of id)hash=(hash*31+character.charCodeAt(0))|0;return colors[(hash>>>0)%colors.length]!}
