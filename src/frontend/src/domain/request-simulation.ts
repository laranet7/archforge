import {validate,type Model,type FlowNode,type FlowEdge,type Endpoint} from './model.ts'
import {faultEffects,readMethod,hashShard,defaultReplica,defaultShard} from './resilience-model.ts'

export const MAX_REQUESTS=1000, MAX_EVENTS=160000, MAX_DURATION=120000
export type RequestMode='single'|'burst'
export type CacheMode='configured'|'cold'|'warm'
export interface RequestSettings {mode:RequestMode;count:number;spreadMs:number;timeoutMs:number;seed:number;endpointId:string;cache:CacheMode}
export const defaultRequestSettings=():RequestSettings=>({mode:'single',count:100,spreadMs:0,timeoutMs:5000,seed:42,endpointId:'',cache:'configured'})
export type RequestCode=200|202|401|404|429|503|504
export type Phase='wait'|'process'|'request'|'response'|'background'|'cacheHit'|'cacheMiss'|'accepted'|'complete'|'timeout'|'rejected'|'jobComplete'|'jobFailed'
export interface Span {id:number;requestId:number;phase:Phase;start:number;end:number;nodeId?:string;edgeId?:string;code?:RequestCode;job?:boolean}
export interface RequestTrace {id:number;endpoint:string;start:number;end:number;code:RequestCode;spans:Span[];job?:'pending'|'completed'|'failed'}
export interface RequestMetrics {total:number;completed:number;success:number;failed:number;timeouts:number;accepted:number;mean:number|null;p50:number|null;p95:number|null;p99:number|null;throughput:number;duration:number;hits:number;misses:number;jobsCompleted:number;jobsFailed:number}
export interface RequestReport {traces:RequestTrace[];spans:Span[];metrics:RequestMetrics;duration:number}
type Task={time:number;seq:number;run:()=>void}
class Heap<T> {
 private a:T[]=[]
 private less:(a:T,b:T)=>boolean
 constructor(less:(a:T,b:T)=>boolean){this.less=less}
 get size(){return this.a.length}
 peek(){return this.a[0]}
 push(v:T){const a=this.a;a.push(v);let i=a.length-1;while(i>0){const p=(i-1)>>1;if(!this.less(a[i]!,a[p]!))break;[a[i],a[p]]=[a[p]!,a[i]!];i=p}}
 pop():T|undefined{const a=this.a;if(!a.length)return;const root=a[0]!,last=a.pop()!;if(a.length){a[0]=last;let i=0;while(true){const l=i*2+1,r=l+1;let b=i;if(l<a.length&&this.less(a[l]!,a[b]!))b=l;if(r<a.length&&this.less(a[r]!,a[b]!))b=r;if(b===i)break;[a[i],a[b]]=[a[b]!,a[i]!];i=b}}return root}
}
type Runtime={cpu:Heap<number>;memory:Heap<number>;memoryCount:number;nextStart:number;nextDispatch:number;queued:number;rr:number;weights:Map<string,number>;quota:Map<string,{window:number;used:number}>}
type Context={trace:RequestTrace;endpoint:Endpoint;deadline:number;job:boolean;done:boolean;path:FlowEdge[];nodeId:string}
const integer=(v:number,min:number,max:number)=>Number.isInteger(v)&&v>=min&&v<=max
function random(seed:number,id:number,key:string){let h=(seed^Math.imul(id,0x9e3779b9))>>>0;for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);return ((h^(h>>>16))>>>0)/4294967296}
const percentile=(values:number[],p:number)=>values.length?values[Math.ceil(values.length*p)-1]!:null
export function requestEligibility(model:Model):string|null{
 const issue=validate(model)[0];if(issue)return issue
 // Tick-based feedback/replay have different semantics; do not silently approximate them.
 if(model.nodes.some(n=>n.data.kind==='circuitBreaker'))return 'requestBreakerUnsupported'
 if(!model.edges.some(e=>e.source===model.nodes.find(n=>n.data.kind==='source')?.id))return 'requestNoConnection'
 return null
}
export function runRequests(model:Model,settings:RequestSettings):RequestReport{
 const issue=requestEligibility(model);if(issue)throw Error(issue)
 const {mode,spreadMs,timeoutMs,seed,cache}=settings
 if(!['single','burst'].includes(mode)||(mode==='burst'&&(!integer(settings.count,1,MAX_REQUESTS)||!integer(spreadMs,0,60000)))||!integer(timeoutMs,1,60000)||!integer(seed,0,2147483647)||!['configured','cold','warm'].includes(cache))throw Error('requestSettingsInvalid')
 const endpoint=model.workload.endpoints.find(e=>e.id===settings.endpointId);if(!endpoint)throw Error('requestEndpointMissing')
 const count=mode==='single'?1:settings.count
 const source=model.nodes.find(n=>n.data.kind==='source')!,nodes=new Map(model.nodes.map(n=>[n.id,n])),out=new Map<string,FlowEdge[]>(),runtime=new Map<string,Runtime>(),connections=new Map<string,number>()
 for(const e of model.edges)if(e.data.weight>0)out.set(e.source,[...(out.get(e.source)??[]),e])
 for(const n of model.nodes){
  const c=n.data.config,r=c.inherit?model.resources:c.resources,cpu=new Heap<number>((a,b)=>a<b),memory=new Heap<number>((a,b)=>a<b)
  for(let i=0;i<Math.max(1,Math.floor(r.cores));i++)cpu.push(0)
  const slots=c.baseMb>r.memoryMb?0:c.requestMb>0?Math.floor((r.memoryMb-c.baseMb)/c.requestMb):MAX_REQUESTS
  runtime.set(n.id,{cpu,memory,memoryCount:Math.min(MAX_REQUESTS,slots),nextStart:0,nextDispatch:0,queued:0,rr:0,weights:new Map(),quota:new Map()})
 }
 const pending=new Heap<Task>((a,b)=>a.time===b.time?a.seq<b.seq:a.time<b.time)
 const traces:RequestTrace[]=[],spans:Span[]=[]
 let seq=0,now=0,hits=0,misses=0,jobsCompleted=0,jobsFailed=0,events=0
 function schedule(time:number,run:()=>void){if(!Number.isFinite(time)||seq>=MAX_EVENTS)throw Error('requestEventLimit');pending.push({time,seq:seq++,run})}
 const effects=(time:number)=>faultEffects(model.faults??[],time/1000)
 const available=(n:FlowNode,time:number)=>{const effect=effects(time).nodes.get(n.id);return n.data.config.enabled&&(n.data.config.healthy??true)&&!effect?.outage&&effect?.capacityFactor!==0}
 const usable=(e:FlowEdge,time:number)=>{const effect=effects(time).edges.get(e.id);return !effect?.outage&&effect?.lossFactor!==0}
 function record(ctx:Context,phase:Phase,start:number,end:number,fields:Partial<Pick<Span,'nodeId'|'edgeId'|'code'>>={}){
  if(spans.length>=MAX_EVENTS)throw Error('requestEventLimit')
  const span:Span={id:spans.length,requestId:ctx.trace.id,phase,start,end:Math.max(start,Math.min(end,ctx.deadline)),...fields,...(ctx.job?{job:true}:{})}
  spans.push(span);ctx.trace.spans.push(span)
 }
 const release=(e:FlowEdge)=>connections.set(e.id,Math.max(0,(connections.get(e.id)??0)-1))
 function finish(ctx:Context,code:RequestCode){
  if(ctx.done)return;ctx.done=true
  for(const e of ctx.path)release(e);ctx.path=[]
  if(ctx.job){const ok=code<400;ctx.trace.job=ok?'completed':'failed';if(ok)jobsCompleted++;else jobsFailed++;record(ctx,ok?'jobComplete':'jobFailed',now,now,{nodeId:ctx.nodeId,code})}
  else {ctx.trace.code=code;ctx.trace.end=now;record(ctx,code===504?'timeout':'complete',now,now,{nodeId:source.id,code})}
 }
 function returnResponse(ctx:Context,code:RequestCode){
  if(ctx.done)return
  if(ctx.job||!ctx.path.length){finish(ctx,code);return}
  const e=ctx.path[ctx.path.length-1]!;travel(ctx,e,true,code)
 }
 function reject(ctx:Context,code:RequestCode){record(ctx,'rejected',now,now,{nodeId:ctx.nodeId,code});returnResponse(ctx,code)}
 function travel(ctx:Context,e:FlowEdge,reverse=false,code:RequestCode=200){
  if(ctx.done)return
  const effect=effects(now).edges.get(e.id),delay=e.data.networkMs+(effect?.latencyMs??0),at=now+delay
  const phase=ctx.job?'background':reverse?'response':'request'
  const lost=!!effect?.outage||random(seed,ctx.trace.id,e.id+(reverse?':return':':send'))>=(effect?.lossFactor??1)
  record(ctx,phase,now,at,{edgeId:e.id,...(reverse?{code}:{}),...(lost?{code:504 as const}:{})})
  if(lost)return // A lost transport is observed at the caller deadline, not as a manufactured reply.
  if(at>=ctx.deadline)return
  if(!reverse){ctx.path.push(e);connections.set(e.id,(connections.get(e.id)??0)+1)}
  schedule(at,()=>{if(ctx.done)return
   if(reverse){release(e);ctx.path.pop();ctx.nodeId=e.source;returnResponse(ctx,code)}
   else arrive(ctx,nodes.get(e.target)!)
  })
 }
 function choose(ctx:Context,n:FlowNode,links:FlowEdge[]):FlowEdge|undefined{
  if(!links.length)return
  const rt=runtime.get(n.id)!,c=n.data.config
  if(n.data.kind==='gateway'){
   if(c.strategy==='roundRobin')return links[rt.rr++%links.length]
   if(c.strategy==='leastConnections'){const ordered=links.map((_,i)=>links[(i+rt.rr)%links.length]!);rt.rr++;return ordered.reduce((a,b)=>(connections.get(a.id)??0)<=(connections.get(b.id)??0)?a:b)}
   // Smooth weighted round-robin; deterministic and exact for integral weights.
   let total=0,best=links[0]!
   for(const e of links){total+=e.data.weight;rt.weights.set(e.id,(rt.weights.get(e.id)??0)+e.data.weight);if(rt.weights.get(e.id)!>rt.weights.get(best.id)!)best=e}
   rt.weights.set(best.id,rt.weights.get(best.id)!-total);return best
  }
  let pick=random(seed,ctx.trace.id,n.id+':route')*links.reduce((sum,e)=>sum+e.data.weight,0)
  for(const e of links){pick-=e.data.weight;if(pick<0)return e}return links.at(-1)
 }
 function route(ctx:Context,n:FlowNode){
  if(ctx.done)return
  const {kind,config:c}=n.data,ep=ctx.endpoint,rt=runtime.get(n.id)!
  let links=out.get(n.id)??[],terminal=links.length===0
  if(kind==='source'&&!links.length){reject(ctx,503);return}
  if(kind==='gateway'&&(c.healthCheck??true)){links=links.filter(e=>usable(e,now)&&available(nodes.get(e.target)!,now));if(!links.length){reject(ctx,503);return}}
  if(kind==='apiGateway'){
   if(c.authRequired&&random(seed,ctx.trace.id,'credentials')>=(ep.credentialsPct??100)/100){reject(ctx,401);return}
   const exact=links.filter(e=>!e.data.fallback&&['*',ep.method].includes(e.data.method??'*')&&['*',ep.path].includes(e.data.path??'*'))
   const score=(e:FlowEdge)=>(e.data.path&&e.data.path!=='*'?2:0)+(e.data.method&&e.data.method!=='*'?1:0)
   links=exact.length?exact.filter(e=>score(e)===Math.max(...exact.map(score))):links.filter(e=>e.data.fallback)
   if(!links.length){reject(ctx,404);return}
  }
  if((kind==='apiGateway'||kind==='rateLimiter')&&c.policyRps>0){
   const key=c.rateScope==='client'?ep.client:'*',window=Math.floor(now/1000),old=rt.quota.get(key),used=old?.window===window?old.used:0
   if(used+1>c.policyRps){reject(ctx,429);return}rt.quota.set(key,{window,used:used+1})
  }
  if(kind==='cache'||kind==='cdn'){
   const hit=readMethod(ep.method)&&(cache==='warm'||(cache==='configured'&&random(seed,ctx.trace.id,n.id+':cache')<c.hitRate/100))
   if(hit)hits++;else misses++
   record(ctx,hit?'cacheHit':'cacheMiss',now,now,{nodeId:n.id})
   links=links.filter(e=>hit?e.data.route==='hit':e.data.route==='miss'||e.data.route==='all')
   // With an explicit miss dependency, a hit returns directly. Missing miss route is an error.
   if(!links.length){if(hit)returnResponse(ctx,200);else reject(ctx,503);return}
  }
  if(kind==='replicaRouter'){
   const conf=c.replica??defaultReplica(),db=links.filter(e=>nodes.get(e.target)?.data.kind==='database'),p=db.filter(e=>e.data.replicaRole==='primary'),primary=p.length===1&&usable(p[0]!,now)&&available(nodes.get(p[0]!.target)!,now)?p:[]
   const replicas=db.filter(e=>e.data.replicaRole==='replica'&&(e.data.lagMs??0)<=conf.maxLagMs&&usable(e,now)&&available(nodes.get(e.target)!,now))
   links=readMethod(ep.method)?replicas.length?replicas:conf.readFallback?primary:[]:primary
   if(!links.length){reject(ctx,503);return}
  }
  if(kind==='shardRouter'){
   const count=(c.shard??defaultShard()).count,index=ep.shardKey?hashShard(ep.shardKey,count):Math.floor(random(seed,ctx.trace.id,n.id+':shard')*count)
   links=links.filter(e=>e.data.shardIndex===index&&nodes.get(e.target)?.data.kind==='database')
   if(links.length!==1){reject(ctx,503);return}
  }
  const next=choose(ctx,n,links)
  if(kind==='queue'){
   // A queue separates the synchronous ACK from the independent background job.
   if(!next||ctx.job){reject(ctx,503);return}
   if(rt.queued>=c.queueLimit){reject(ctx,503);return}
   const dispatch=Math.max(now,rt.nextDispatch),jobDeadline=Math.min(MAX_DURATION,now+timeoutMs)
   rt.nextDispatch=dispatch+(c.limitRps>0?1000/c.limitRps:0);rt.queued++
   const job:Context={trace:ctx.trace,endpoint:ep,deadline:jobDeadline,job:true,done:false,path:[],nodeId:n.id}
   ctx.trace.job='pending';record(ctx,'accepted',now,now,{nodeId:n.id,code:202})
   if(dispatch>now)record(job,'wait',now,dispatch,{nodeId:n.id})
   schedule(jobDeadline,()=>{if(!job.done){if(dispatch>=jobDeadline)rt.queued--;finish(job,504)}})
   if(dispatch<jobDeadline)schedule(dispatch,()=>{rt.queued--;if(!job.done)travel(job,next)})
   returnResponse(ctx,202);return
  }
  if(next){travel(ctx,next);return}
  if(terminal){returnResponse(ctx,200);return}
  reject(ctx,503)
 }
 function arrive(ctx:Context,n:FlowNode){
  if(ctx.done)return
  ctx.nodeId=n.id
  if(!available(n,now)){reject(ctx,503);return}
  if(['source','sink'].includes(n.data.kind)){route(ctx,n);return}
  const c=n.data.config,rt=runtime.get(n.id)!,effect=effects(now).nodes.get(n.id),factor=effect?.capacityFactor??1
  if(!rt.memoryCount){reject(ctx,503);return}
  const memAvailable=rt.memory.size>=rt.memoryCount?rt.memory.peek()!:0
  const cpuAvailable=rt.cpu.peek()!,start=Math.max(now,memAvailable,cpuAvailable,n.data.kind!=='queue'?rt.nextStart:0)
  const cost=c.cpuMs*(n.data.kind==='api'?ctx.endpoint.complexity:1)/factor
  const service=Math.max(cost,c.serviceMs*(['api','worker'].includes(n.data.kind)?ctx.endpoint.durationFactor??1:1)+(effect?.latencyMs??0))
  if(start>now)record(ctx,'wait',now,start,{nodeId:n.id})
  if(start>=ctx.deadline)return
  const end=start+service
  rt.cpu.pop();rt.cpu.push(Math.min(ctx.deadline,start+cost))
  if(rt.memory.size>=rt.memoryCount)rt.memory.pop()
  rt.memory.push(Math.min(end,ctx.deadline))
  if(n.data.kind!=='queue'&&c.limitRps>0)rt.nextStart=start+1000/c.limitRps
  record(ctx,'process',start,end,{nodeId:n.id})
  if(end<ctx.deadline)schedule(end,()=>{if(ctx.done)return;if(!available(n,now)){reject(ctx,503);return}route(ctx,n)})
 }
 for(let i=0;i<count;i++){
  const start=count===1?0:spreadMs*i/(count-1),trace:RequestTrace={id:i+1,endpoint:endpoint.method+' '+endpoint.path,start,end:start,code:504,spans:[]},ctx:Context={trace,endpoint,deadline:start+timeoutMs,job:false,done:false,path:[],nodeId:source.id}
  traces.push(trace);schedule(start,()=>arrive(ctx,source));schedule(ctx.deadline,()=>finish(ctx,504))
 }
 while(pending.size){const task=pending.pop()!;if(++events>MAX_EVENTS)throw Error('requestEventLimit');now=task.time;task.run()}
 spans.sort((a,b)=>a.start-b.start||a.id-b.id)
 for(const tr of traces)tr.spans.sort((a,b)=>a.start-b.start||a.id-b.id)
 const durations=traces.filter(t=>t.code<400).map(t=>t.end-t.start).sort((a,b)=>a-b)
 const duration=Math.max(0,...traces.map(t=>t.end),spans.reduce((max,s)=>Math.max(max,s.end),0)),httpDuration=Math.max(0,...traces.map(t=>t.end))
 const success=durations.length,timeouts=traces.filter(t=>t.code===504).length
 return {traces,spans,duration,metrics:{total:count,completed:count-timeouts,success,failed:count-success,timeouts,accepted:traces.filter(t=>t.code===202).length,mean:success?durations.reduce((a,b)=>a+b,0)/success:null,p50:percentile(durations,.5),p95:percentile(durations,.95),p99:percentile(durations,.99),throughput:httpDuration>0?success*1000/httpDuration:0,duration:httpDuration,hits,misses,jobsCompleted,jobsFailed}}
}
export function compareRequests(a:Model,b:Model,settings:RequestSettings){
 const ep=a.workload.endpoints.find(e=>e.id===settings.endpointId);if(!ep)throw Error('requestEndpointMissing')
 const matches=b.workload.endpoints.filter(e=>e.method===ep.method&&e.path===ep.path),matching=matches.find(e=>e.id===ep.id)??(matches.length===1?matches[0]:undefined);if(!matching)throw Error(matches.length>1?'requestComparisonEndpointAmbiguous':'requestComparisonEndpoint')
 // Equal synthetic credentials, service complexity, duration and request identity; only architecture changes.
 const left=runRequests(a,settings),right=runRequests({...b,workload:{...b.workload,endpoints:b.workload.endpoints.map(e=>e.id===matching.id?{...ep,id:e.id}:e)}},{...settings,endpointId:matching.id})
 return {a:left.metrics,b:right.metrics}
}
