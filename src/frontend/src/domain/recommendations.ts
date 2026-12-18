import {ingest,makeNode,makeEdge,uid,validate,type Model,type FlowNode} from './model.ts'
import {simulate,type NodeMetrics} from './simulation.ts'
import {evaluate,type Comparison} from './workspace.ts'
export type Action='scaleCpu'|'scaleMemory'|'raiseCapacity'|'replica'|'cacheReads'|'reviewQueue'|'reviewAuth'|'reviewRoutes'|'reviewQuota'|'reviewHealth'
export interface Recommendation {id:string;nodeId:string;label:string;action:Action;severity:'critical'|'warning';incoming:number;capacity:number;dropped:number;candidate?:Model;comparison?:Comparison}
export interface Analysis {baseline:Comparison;recommendations:Recommendation[]}
const effective=(m:Model,n:FlowNode)=>n.data.config.inherit?m.resources:n.data.config.resources
function changed(model:Model,id:string,fn:(m:Model,n:FlowNode)=>void):Model|undefined{
 const next=ingest(model);const n=next.nodes.find(n=>n.id===id)!
 fn(next,n);return validate(next).length?undefined:next
}
export function analyze(model:Model):Analysis{
 const m=ingest(model),r=simulate(m),baseline=evaluate(m,10),recs:Recommendation[]=[]
 function add(n:FlowNode,s:NodeMetrics,action:Action,candidate?:Model){recs.push({id:n.id+'-'+action,nodeId:n.id,label:n.data.label,action,severity:s.health==='critical'||s.dropped>0?'critical':'warning',incoming:s.incoming,capacity:s.capacity,dropped:s.dropped,...(candidate?{candidate}:{})})}
 const ordered=m.nodes.filter(n=>!['source','sink'].includes(n.data.kind)).sort((a,b)=>r.node[b.id]!.dropped-r.node[a.id]!.dropped||r.node[b.id]!.incoming-r.node[a.id]!.incoming)
 for(const n of ordered){
  const s=r.node[n.id]!,c=n.data.config,resource=effective(m,n)
  if(s.status[401]>0)add(n,s,'reviewAuth')
  if(s.status[404]>0)add(n,s,'reviewRoutes')
  if(s.status[429]>0)add(n,s,'reviewQuota')
  if(!c.enabled||!c.healthy||s.faultIds.length||(['gateway','circuitBreaker','replicaRouter','shardRouter'].includes(n.data.kind)&&s.status[503]>0&&s.processed>=s.incoming)){if(s.incoming>0)add(n,s,'reviewHealth');continue}
  if(s.health!=='warning'&&s.health!=='critical')continue
  if(n.data.kind==='queue'){add(n,s,'reviewQueue');continue}
  if(s.bottleneck==='cpu'){
   const cores=Math.min(256,Math.max(resource.cores+1,Math.ceil(resource.cores*s.incoming/Math.max(s.capacity,.01)/.7)))
   if(cores>resource.cores)add(n,s,'scaleCpu',changed(m,n.id,(x,y)=>{const resources=effective(x,y);y.data.config.inherit=false;y.data.config.resources={...resources,cores}}))
  }else if(s.bottleneck==='memory'){
   const memoryMb=Math.min(1048576,Math.max(resource.memoryMb+128,Math.ceil((c.baseMb+Math.max(0,resource.memoryMb-c.baseMb)*s.incoming/Math.max(s.capacity,.01)/.7)/128)*128,Math.ceil((c.baseMb+128)/128)*128))
   if(memoryMb>resource.memoryMb)add(n,s,'scaleMemory',changed(m,n.id,(x,y)=>{const resources=effective(x,y);y.data.config.inherit=false;y.data.config.resources={...resources,memoryMb}}))
  }else if(s.bottleneck==='limit'&&c.limitRps>0){
   const limit=Math.min(1e9,Math.ceil(Math.max(c.limitRps+1,s.incoming/.7)))
   if(limit>c.limitRps)add(n,s,'raiseCapacity',changed(m,n.id,(_,y)=>{y.data.config.limitRps=limit}))
  }
  const incoming=m.edges.filter(e=>e.target===n.id)
  if(n.data.kind==='api'&&incoming.length===1&&m.nodes.find(v=>v.id===incoming[0]!.source)?.data.kind==='gateway'){
   add(n,s,'replica',changed(m,n.id,(x,y)=>{
    const replica=makeNode('api',y.position.x,y.position.y+180)
    replica.data={...y.data,label:(y.data.label+' replica').slice(0,120),config:structuredClone(y.data.config)}
    x.nodes.push(replica)
    const link=structuredClone(x.edges.find(e=>e.target===y.id)!);link.id=uid();link.target=replica.id;x.edges.push(link)
    for(const edge of x.edges.filter(e=>e.source===y.id)){const copy=structuredClone(edge);copy.id=uid();copy.source=replica.id;x.edges.push(copy)}
   }))
  }
  if(n.data.kind==='database'&&m.workload.endpoints.every(ep=>ep.weight===0||ep.method==='GET')&&incoming.length&&incoming.every(e=>m.nodes.find(v=>v.id===e.source)?.data.kind==='api')){
   add(n,s,'cacheReads',changed(m,n.id,(x,y)=>{
    const cache=makeNode('cache',y.position.x-220,y.position.y+170);cache.data.label='Read cache (50% hit assumption)';cache.data.config.hitRate=50;x.nodes.push(cache)
    for(const edge of x.edges.filter(e=>e.target===y.id))edge.target=cache.id
    const miss=makeEdge(cache.id,y.id);miss.data.route='miss';x.edges.push(miss)
   }))
  }
 }
 // Evaluate at most six independent alternatives; keep every advisory explanation visible (bounded graph).
 let evaluated=0
 for(const item of recs){if(item.candidate&&evaluated<6){item.comparison=evaluate(item.candidate,10);evaluated++}else delete item.candidate}
 recs.sort((a,b)=>Number(b.severity==='critical')-Number(a.severity==='critical')||((b.comparison?.completed??baseline.completed)-(a.comparison?.completed??baseline.completed)))
 return {baseline,recommendations:recs}
}
