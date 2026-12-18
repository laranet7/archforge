import { type Model, type FlowNode, type FlowEdge, type Endpoint, validate, topological } from './model.ts'
export type StatusCode=200|401|404|429|503
export type StatusCounts=Record<StatusCode,number>
export const counters=():StatusCounts=>({200:0,401:0,404:0,429:0,503:0})
export interface Traffic { id:string; method:string; path:string; client:string; valid:boolean; complexity:number; duration:number; rate:number; latency:number }
interface Cohort { count:number; until:number }
export interface SimulationState { clock:number; queues:Record<string,Traffic[]>; active:Record<string,Cohort[]> }
export const freshState=():SimulationState=>({clock:0,queues:{},active:{}})
export interface NodeMetrics { incoming:number; processed:number; dropped:number; capacity:number; cpu:number; memoryMb:number; backlog:number; latencyMs:number; activeConnections:number; status:StatusCounts; health:'idle'|'ok'|'warning'|'critical'; bottleneck:'cpu'|'memory'|'limit'|'unbounded'|'disabled' }
export interface Advice { nodeId:string; code:'scale'|'memory'|'limit'|'queue'|'disabled'|'cache'|'disconnected' }
export interface Result { offered:number; completed:number; failed:number; backlog:number; latencyMs:number; node:Record<string,NodeMetrics>; edge:Record<string,number>; edgeClasses:Record<string,Record<string,number>>; edgeActive:Record<string,number>; status:StatusCounts; advice:Advice[]; issues:string[]; state:SimulationState }
export const emptyResult=():Result=>({offered:0,completed:0,failed:0,backlog:0,latencyMs:0,node:{},edge:{},edgeClasses:{},edgeActive:{},status:counters(),advice:[],issues:[],state:freshState()})
const epsilon=1e-9
const sum=(traffic:Traffic[])=>traffic.reduce((a,b)=>a+b.rate,0)
const average=(traffic:Traffic[],fn:(item:Traffic)=>number)=>sum(traffic)>0?traffic.reduce((a,b)=>a+b.rate*fn(b),0)/sum(traffic):0
const scale=(traffic:Traffic[],factor:number)=>traffic.map(b=>({...b,rate:b.rate*factor})).filter(b=>b.rate>epsilon)
function merge(traffic:Traffic[]):Traffic[]{
 const groups=new Map<string,Traffic>()
 for(const b of traffic){if(b.rate<=epsilon)continue;const k=b.id+'\0'+b.valid+'\0'+b.client+'\0'+b.method+'\0'+b.path+'\0'+b.complexity+'\0'+b.duration;const old=groups.get(k);if(old){old.latency=(old.latency*old.rate+b.latency*b.rate)/(old.rate+b.rate);old.rate+=b.rate}else groups.set(k,{...b})}
 return [...groups.values()]
}
const durationMs=(n:FlowNode,b:Traffic)=>n.data.config.serviceMs*(['api','worker'].includes(n.data.kind)?b.duration:1)
const makeTraffic=(ep:Endpoint,rate:number):Traffic[]=>{
 const base={id:ep.id,method:ep.method,path:ep.path,client:ep.client??'Web',complexity:ep.complexity,duration:ep.durationFactor??1,latency:0}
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
export function simulate(m:Model, previous:SimulationState|Record<string,number>={},seconds=1):Result{
 const r=emptyResult();r.issues=validate(m);if(r.issues.length)return r
 const delta=Math.min(10,Math.max(.01,Number.isFinite(seconds)?seconds:1))
 const prior=('clock' in previous&&typeof previous.clock==='number'&&'queues' in previous&&'active' in previous)?previous as SimulationState:null
 const clock=prior?.clock??0;r.state.clock=clock+delta
 const oldBacklog=prior?{}:previous as Record<string,number>
 const totalWeight=m.workload.endpoints.reduce((a,e)=>a+e.weight,0)
 const traffic=m.workload.endpoints.flatMap(ep=>makeTraffic(ep,m.workload.users*m.workload.interactions*ep.weight*ep.calls/totalWeight))
 r.offered=sum(traffic)
 const arrivals=new Map<string,Traffic[]>(), order=topological(m)!,out=new Map<string,FlowEdge[]>(), byId=new Map(m.nodes.map(n=>[n.id,n]))
 const targetConnections=new Map<string,number>()
 for(const e of m.edges){out.set(e.source,[...(out.get(e.source)??[]),e]);r.edge[e.id]=0;r.edgeClasses[e.id]={};r.edgeActive[e.id]=0}
 let completedTime=0
 function finish(b:Traffic){r.completed+=b.rate;r.status[200]+=b.rate;completedTime+=b.rate*b.latency}
 function reject(stats:NodeMetrics,code:401|404|429|503,rate:number){if(rate<=epsilon)return;stats.status[code]+=rate;r.status[code]+=rate;stats.dropped+=rate;r.failed+=rate}
 function transmit(e:FlowEdge,b:Traffic,rate:number){
  if(rate<=epsilon)return;r.edge[e.id]=(r.edge[e.id]??0)+rate
  r.edgeClasses[e.id]![b.id]=(r.edgeClasses[e.id]![b.id]??0)+rate
  const target=arrivals.get(e.target)??[];target.push({...b,rate,latency:b.latency+e.data.networkMs});arrivals.set(e.target,target)
 }
 function split(links:FlowEdge[],b:Traffic,equal=false){
  if(!links.length){finish(b);return}
  const total=equal?links.length:links.reduce((a,e)=>a+e.data.weight,0)
  for(const e of links)transmit(e,b,b.rate*(equal?1:e.data.weight)/total)
 }
 // Bounded deterministic fluid scheduler: 8 substeps, maximum 8 slices/class/substep.
 // Cohorts keep connections active for configured target service duration; no fake actual requests.
 function balance(node:FlowNode,links:FlowEdge[],batches:Traffic[],stats:NodeMetrics){
  const c=node.data.config
  const eligible=links.filter(e=>!(c.healthCheck??true)||(byId.get(e.target)?.data.config.enabled&&(byId.get(e.target)?.data.config.healthy??true)))
  if(!eligible.length){const total=sum(batches);reject(stats,503,total);if(total>epsilon){stats.health='critical';r.advice.push({nodeId:node.id,code:'disconnected'})}return}
  const lists=new Map<string,Cohort[]>(eligible.map(e=>[e.id,(prior?.active[e.id]??[]).filter(x=>x.until>clock).map(x=>({...x}))]))
  const integral=new Map<string,number>(eligible.map(e=>[e.id,(lists.get(e.id)??[]).reduce((a,x)=>a+x.count*Math.min(delta,Math.max(0,x.until-clock)),0)]))
  const steps=8,step=delta/steps
  const countAt=(id:string,time:number)=>(lists.get(id)??[]).reduce((a,x)=>a+(x.until>time?x.count:0),0)
  function addConnection(e:FlowEdge,b:Traffic,rate:number,time:number){
   transmit(e,b,rate/delta) // rate here is request count allocated within this substep
   const target=byId.get(e.target)!
   const service=durationMs(target,b)/1000
   const until=time+Math.max(0,service)
   if(service<=0||rate<=epsilon)return
   integral.set(e.id,(integral.get(e.id)??0)+rate*Math.min(service,Math.max(0,clock+delta-time)))
   const list=lists.get(e.id)!;const last=list.find(x=>Math.abs(x.until-until)<1e-6)
   if(last)last.count+=rate;else list.push({count:rate,until})
  }
  const strategy=c.strategy??'weightedRoundRobin'
  for(let i=0;i<steps;i++){
   const time=clock+i*step+step/2
   for(const e of eligible)lists.set(e.id,lists.get(e.id)!.filter(x=>x.until>time))
   for(const b of batches){
    const amount=b.rate*step
    if(strategy==='leastConnections'){
     // In large workloads, distribute sub-batches; equal-load ties rotate via edge order.
     const slices=Math.min(8,Math.max(1,eligible.length*2))
     for(let part=0;part<slices;part++){
      const start=(i+part)%eligible.length;let chosen=eligible[start]!
      for(let j=1;j<eligible.length;j++){const candidate=eligible[(start+j)%eligible.length]!;if(countAt(candidate.id,time)<countAt(chosen.id,time)-epsilon)chosen=candidate}
      addConnection(chosen,b,amount/slices,time)
     }
    }else{
     const total=strategy==='roundRobin'?eligible.length:eligible.reduce((a,e)=>a+e.data.weight,0)
     for(const e of eligible)addConnection(e,b,amount*(strategy==='roundRobin'?1:e.data.weight)/total,time)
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
  const c=n.data.config,kind=n.data.kind, resource=c.inherit?m.resources:c.resources
  const incomingTraffic=merge(kind==='source'?traffic:arrivals.get(n.id)??[])
  const incoming=sum(incomingTraffic)
  let queued:Traffic[]=[]
  if(kind==='queue'){
   if(prior)queued=(prior.queues[n.id]??[]).map(b=>({...b,rate:b.rate/delta}))
   else if(Number.isFinite(oldBacklog[n.id])){const count=Math.max(0,Math.min(c.queueLimit,oldBacklog[n.id]!));const mix=m.workload.endpoints.flatMap(ep=>makeTraffic(ep,ep.weight*ep.calls));queued=scale(mix,count/(Math.max(epsilon,sum(mix))*delta))}
  }
  const validPrevious=sum(queued)*delta,availableTraffic=merge([...incomingTraffic,...queued]),available=sum(availableTraffic)
  const cpuCost=c.cpuMs*(kind==='api'?(average(availableTraffic,b=>b.complexity)||1):1)
  const meanService=average(availableTraffic,b=>durationMs(n,b))||c.serviceMs
  const cpuCap=cpuCost>0?resource.cores*1000/cpuCost:Infinity
  const memoryCap=c.baseMb>resource.memoryMb?0:c.requestMb>0&&meanService>0?Math.max(0,resource.memoryMb-c.baseMb)/(c.requestMb*meanService/1000):Infinity
  const limit=c.limitRps>0?c.limitRps:Infinity
  const isEnabled=c.enabled&&(c.healthy??true)
  let capacity=isEnabled?Math.min(cpuCap,memoryCap,limit):0
  if(kind==='source'||kind==='sink')capacity=isEnabled?Infinity:0
  const processed=Math.min(available,capacity),excess=Math.max(0,available-processed)
  const backlog=kind==='queue'&&isEnabled?Math.min(c.queueLimit,excess*delta):0
  const dropped=Math.max(0,excess-backlog/delta)
  if(backlog>epsilon)r.state.queues[n.id]=scale(availableTraffic,backlog/Math.max(epsilon,available))
  const utilization=Number.isFinite(capacity)?capacity>0?available/capacity:available>0?Infinity:0:0
  const cpu=(kind==='source'||kind==='sink')?0:Math.min(100,processed*cpuCost/(resource.cores*1000)*100)
  const memoryMb=(kind==='source'||kind==='sink')?0:c.baseMb+processed*meanService/1000*c.requestMb
  const health=available===0?'idle':dropped>epsilon||utilization>1||backlog>0?'critical':utilization>.7?'warning':'ok'
  const bottleneck=!isEnabled?'disabled':!Number.isFinite(capacity)?'unbounded':capacity===memoryCap?'memory':capacity===cpuCap?'cpu':'limit'
  const queueWait=kind==='queue'&&processed>0?validPrevious/processed*1000:0
  const stats:NodeMetrics={incoming,processed,dropped:0,capacity,cpu,memoryMb,backlog,latencyMs:meanService+queueWait,health,bottleneck,activeConnections:targetConnections.get(n.id)??0,status:counters()}
  r.node[n.id]=stats;reject(stats,503,dropped);r.backlog+=backlog
  if(available>0&&health!=='ok'&&health!=='idle')r.advice.push({nodeId:n.id,code:!isEnabled?'disabled':kind==='queue'?'queue':bottleneck==='memory'?'memory':bottleneck==='limit'?'limit':'scale'})
  const admitted=scale(availableTraffic,available>0?processed/available:0).map(b=>({...b,latency:b.latency+durationMs(n,b)+queueWait}))
  const links=out.get(n.id)??[]
  if(kind==='source'&&!links.length){r.advice.push({nodeId:n.id,code:'disconnected'});reject(stats,503,processed);continue}
  if(kind==='gateway'){balance(n,links,admitted,stats);continue}
  if(kind==='apiGateway'||kind==='rateLimiter'){
   let eligible=admitted
   if(kind==='apiGateway'&&c.authRequired){reject(stats,401,sum(eligible.filter(b=>!b.valid)));eligible=eligible.filter(b=>b.valid)}
   if(kind==='apiGateway'){
    reject(stats,404,sum(eligible.filter(b=>!routing(links,b).length)));eligible=eligible.filter(b=>routing(links,b).length)
   }
   const policy=applyPolicy(eligible,c.policyRps??0,c.rateScope??'global')
   reject(stats,429,policy.rejected)
   for(const b of policy.admitted)split(kind==='apiGateway'?routing(links,b):links,b)
   continue
  }
  if(kind==='cache'||kind==='cdn'){
   for(const b of admitted){
    split(links.filter(e=>e.data.route==='hit'),{...b,rate:b.rate*c.hitRate/100})
    split(links.filter(e=>e.data.route==='miss'||e.data.route==='all'),{...b,rate:b.rate*(1-c.hitRate/100)})
   }
  }else for(const b of admitted)split(links,b)
 }
 r.latencyMs=r.completed?completedTime/r.completed:0
 return r
}
export function backlogOf(r:Result):Record<string,number>{return Object.fromEntries(Object.entries(r.node).map(([id,n])=>[id,n.backlog]))}
export const trafficColor=(id:string)=>{const colors=['#70e3ed','#fbbf24','#c084fc','#34d399','#60a5fa','#fb923c','#f472b6','#a3e635'];let hash=0;for(const character of id)hash=(hash*31+character.charCodeAt(0))|0;return colors[(hash>>>0)%colors.length]!}
