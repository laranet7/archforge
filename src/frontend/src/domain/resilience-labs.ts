import {ingest,initial,makeNode,makeEdge,type Model,type FlowNode,type FlowEdge} from './model.ts'
import {freshState,simulate,type Result} from './simulation.ts'
import {hashShard,type FaultEvent,type BreakerPhase} from './resilience-model.ts'
export type LabId='failover'|'breaker'|'replicas'|'shards'
export const labs:LabId[]=['failover','breaker','replicas','shards']
const node=(kind:FlowNode['data']['kind'],id:string,label:string,x:number,y:number)=>{const n=makeNode(kind,x,y,id);n.data.label=label;return n}
const edge=(source:string,target:string,id=source+'-'+target)=>makeEdge(source,target,id)
const fault=(id:string,targetId:string,startSec:number,durationSec:number,kind:FaultEvent['kind']='outage',value=100,targetType:FaultEvent['targetType']='node'):FaultEvent=>({id,targetType,targetId,startSec,durationSec,kind,value})
export function labModel(id:LabId):Model{
 const m=initial();m.exampleId=id;m.workload.users=180;m.workload.interactions=2
 m.workload.endpoints=m.workload.endpoints.map(e=>({...e,weight:e.method==='GET'?75:25,complexity:1,durationFactor:1}))
 if(id==='failover'){
  m.title='Load balancer failover';m.nodes=[node('source','clients','Clients',0,140),node('gateway','lb','Load balancer',300,140),node('api','api-a','API A',600,0),node('api','api-b','API B',600,280),node('database','db','Database',900,140)]
  m.nodes[2]!.data.config.limitRps=250;m.nodes[3]!.data.config.limitRps=250
  m.edges=[edge('clients','lb'),edge('lb','api-a'),edge('lb','api-b'),edge('api-a','db'),edge('api-b','db')]
  m.faults=[fault('api-a-down','api-a',5,7),fault('link-degrade','lb-api-b',16,4,'loss',25,'edge')]
 }else if(id==='breaker'){
  m.title='Circuit breaker recovery';m.nodes=[node('source','clients','Clients',0,100),node('api','api','Checkout API',300,100),node('circuitBreaker','breaker','Circuit breaker',600,100),node('database','db','Orders DB',900,100)]
  m.nodes[2]!.data.config.breaker={thresholdPct:50,badTicks:2,cooldownSec:4,probeRps:30}
  m.edges=[edge('clients','api'),edge('api','breaker'),edge('breaker','db')]
  m.faults=[fault('database-down','db',4,9)]
 }else if(id==='replicas'){
  m.title='Database primary & read replicas'
  const router=node('replicaRouter','router','Read/write router',300,140);router.data.config.replica={readFallback:true,maxLagMs:500,replayFactor:1}
  m.nodes=[node('source','clients','Clients',0,140),router,node('database','primary','Primary DB',620,0),node('database','replica-a','Read replica A',620,165),node('database','replica-b','Read replica B',620,330)]
  const primary=edge('router','primary'),a=edge('router','replica-a'),b=edge('router','replica-b')
  primary.data.replicaRole='primary';a.data.replicaRole='replica';a.data.lagMs=100;b.data.replicaRole='replica';b.data.lagMs=1800
  m.edges=[edge('clients','router'),primary,a,b];m.faults=[fault('primary-outage','primary',6,5),fault('replica-a-outage','replica-a',15,4)]
 }else{
  m.title='Sharding & hot partition'
  const router=node('shardRouter','router','Shard router',300,140);router.data.config.shard={count:3}
  const indexes=[0,1,2];m.nodes=[node('source','clients','Clients',0,140),router,...indexes.map(i=>node('database','shard-'+i,'Shard '+i,620,i*180))]
  for(const n of m.nodes.filter(n=>n.data.kind==='database'))n.data.config.limitRps=210
  m.edges=[edge('clients','router'),...indexes.map(i=>{const e=edge('router','shard-'+i);e.data.shardIndex=i;return e})]
  m.workload.endpoints[0]!.shardKey='tenant-hot';m.workload.endpoints[1]!.shardKey=''
  m.faults=[fault('hot-partition','shard-'+hashShard('tenant-hot',3),5,7),fault('slow-shard','shard-1',16,4,'latency',150)]
 }
 return ingest(m)
}
export interface ExperimentTick {second:number;offered:number;baseline:number;completed:number;failed:number;baselineFailed:number;unavailable:number;baselineUnavailable:number;backlog:number;latency:number;baselineLatency:number;faultIds:string[];breakerPhases:Record<string,BreakerPhase>}
export interface Experiment {ticks:ExperimentTick[];baselineCompleted:number;completed:number;extraFailed:number;availabilityPct:number|null;baselineAvailabilityPct:number|null;recoverySec:number|null;lastFaultEnd:number|null;faults:FaultEvent[]}
export function experiment(model:Model,seconds:number):Experiment{
 const m=ingest(model),base=ingest({...m,faults:[]}),length=Math.min(120,Math.max(1,Math.floor(Number.isFinite(seconds)?seconds:30)))
 let a=freshState(),b=freshState(),offered=0,baselineCompleted=0,completed=0,extraFailed=0
 const ticks:ExperimentTick[]=[]
 for(let i=0;i<length;i++){
  const l=simulate(base,a),r=simulate(m,b);if(l.issues.length||r.issues.length)throw Error('invalidDocument')
  a=l.state;b=r.state;offered+=r.offered;baselineCompleted+=l.completed;completed+=r.completed;extraFailed+=r.failed-l.failed
  ticks.push({second:i,offered:r.offered,baseline:l.completed,completed:r.completed,failed:r.failed,baselineFailed:l.failed,unavailable:r.status[503],baselineUnavailable:l.status[503],backlog:r.backlog,latency:r.latencyMs,baselineLatency:l.latencyMs,faultIds:r.activeFaults.map(f=>f.id),breakerPhases:Object.fromEntries(Object.entries(r.node).filter(([,n])=>n.breakerPhase!==undefined).map(([id,n])=>[id,n.breakerPhase!]))})
 }
 const faults=m.faults??[],lastFaultEnd=faults.length?Math.max(...faults.map(f=>f.startSec+f.durationSec)):null
 // Recovery means first post-schedule tick with throughput and 503s at baseline AND all breakers closed.
 const recovered=lastFaultEnd===null?undefined:ticks.find(t=>t.second>=lastFaultEnd&&t.completed>=t.baseline-1e-6&&t.unavailable<=t.baselineUnavailable+1e-6&&Object.values(t.breakerPhases).every(x=>x==='closed'))
 return {ticks,baselineCompleted,completed,extraFailed,availabilityPct:offered>0?completed/offered*100:null,baselineAvailabilityPct:offered>0?baselineCompleted/offered*100:null,recoverySec:recovered&&lastFaultEnd!==null?recovered.second-lastFaultEnd:null,lastFaultEnd,faults}
}
export function impact(model:Model,targetType:'node'|'edge',targetId:string,result:Result){
 const targetEdge=targetType==='edge'?model.edges.find(e=>e.id===targetId):undefined
 const roots=targetType==='node'&&model.nodes.some(n=>n.id===targetId)?[targetId]:targetEdge?[targetEdge.source,targetEdge.target]:[]
 const walk=(start:string[],reverse:boolean)=>{
  const nodes=new Set(start),edges=new Set<string>(),queue=[...start]
  for(let i=0;i<queue.length;i++){const id=queue[i]!;for(const e of model.edges){if((reverse?e.target:e.source)!==id)continue;edges.add(e.id);const next=reverse?e.source:e.target;if(!nodes.has(next)){nodes.add(next);queue.push(next)}}}
  return {nodes,edges}
 }
 const upstream=walk(targetEdge?[targetEdge.source]:roots,true),downstream=walk(targetEdge?[targetEdge.target]:roots,false)
 const nodes=new Set([...upstream.nodes,...downstream.nodes]),edges=new Set([...upstream.edges,...downstream.edges,...(targetEdge?[targetEdge.id]:[])])
 const observedNodes=[...nodes].filter(id=>(result.node[id]?.status[503]??0)>0),observedEdges=[...edges].filter(id=>(result.edgeDropped[id]??0)>0)
 // Node 503 already includes outgoing link losses, so never add edge loss a second time.
 const observed503=observedNodes.reduce((sum,id)=>sum+(result.node[id]?.status[503]??0),0)
 return {nodes:[...nodes],edges:[...edges],upstream:[...upstream.nodes].filter(id=>!roots.includes(id)),downstream:[...downstream.nodes].filter(id=>!roots.includes(id)),observedNodes,observedEdges,observed503}
}
export function technicalConfiguration(model:Model,targetType:'node'|'edge',targetId:string):string{
 const m=ingest(model)
 if(targetType==='node'){
  const n=m.nodes.find(n=>n.id===targetId);if(!n)return ''
  return JSON.stringify({format:'archforge-node-model-v1',illustrative:true,id:n.id,kind:n.data.kind,technology:n.data.technology,effectiveResources:n.data.config.inherit?m.resources:n.data.config.resources,config:n.data.config,incoming:m.edges.filter(e=>e.target===n.id).map(e=>({id:e.id,source:e.source,...e.data})),outgoing:m.edges.filter(e=>e.source===n.id).map(e=>({id:e.id,target:e.target,...e.data})),scheduledFaults:(m.faults??[]).filter(f=>f.targetType==='node'&&f.targetId===n.id)},null,2)
 }
 const e=m.edges.find(e=>e.id===targetId);if(!e)return ''
 return JSON.stringify({format:'archforge-link-model-v1',illustrative:true,id:e.id,source:e.source,target:e.target,policy:e.data,scheduledFaults:(m.faults??[]).filter(f=>f.targetType==='edge'&&f.targetId===e.id)},null,2)
}
