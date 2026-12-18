import {ingest,type Model} from './model.ts'
import {cleanCosts,defaultCosts} from './planning-model.ts'
export function estimate(model:Model){
 const m=ingest(model),settings=m.costs??defaultCosts()
 const nodes=m.nodes.filter(n=>!['source','sink'].includes(n.data.kind)).map(n=>{
  const r=n.data.config.inherit?m.resources:n.data.config.resources
  const compute=r.cores*settings.cpuHour*settings.hours,ram=r.memoryMb/1024*settings.ramHour*settings.hours
  return {id:n.id,label:n.data.label,cores:r.cores,memoryMb:r.memoryMb,compute,ram,fixed:settings.fixedMonthly,total:compute+ram+settings.fixedMonthly}
 })
 const transfer=settings.egressGb*settings.egressRate,total=nodes.reduce((a,b)=>a+b.total,transfer)
 return {settings:cleanCosts(settings),nodes,transfer,total,overBudget:settings.budget>0&&total>settings.budget}
}
export function infrastructure(model:Model):string{
 const m=ingest(model)
 const nodes=m.nodes.map(n=>({id:n.id,kind:n.data.kind,label:n.data.label,technology:n.data.technology,resources:n.data.config.inherit?m.resources:n.data.config.resources,capacityPolicy:{cpuMs:n.data.config.cpuMs,serviceMs:n.data.config.serviceMs,limitRps:n.data.config.limitRps,enabled:n.data.config.enabled,...(n.data.config.dependencyMode?{dependencyMode:n.data.config.dependencyMode}:{}),...(n.data.config.deepHealthCheck!==undefined?{deepHealthCheck:n.data.config.deepHealthCheck}:{})},...(n.data.config.breaker?{breaker:n.data.config.breaker}:{}),...(n.data.config.replica?{replica:n.data.config.replica}:{}),...(n.data.config.shard?{shard:n.data.config.shard}:{})}))
 return JSON.stringify({format:'archforge-infrastructure-plan-v1',draft:true,title:m.title,nodes,connections:m.edges.map(e=>({source:e.source,target:e.target,...e.data})),costEstimate:estimate(m),simulationFaults:m.faults??[]},null,2)
}
// JSON is valid YAML and Compose accepts it. Use generated service identifiers only;
// all images are deliberately non-routable placeholders, profiles disabled by default.
export function composeDraft(model:Model):string{
 const m=ingest(model),services:Record<string,unknown>={}
 const resources=estimate(m).nodes
 for(const [i,n] of m.nodes.filter(n=>!['source','sink'].includes(n.data.kind)).entries()){
  const r=resources.find(v=>v.id===n.id)!
  services['component-'+(i+1)]={image:'replace-me.invalid/archforge/component-'+(i+1)+':review',profiles:['review-only'],cpus:r.cores,mem_limit:Math.ceil(r.memoryMb)+'m',labels:{'archforge.node-id':n.id,'archforge.kind':n.data.kind}}
 }
 return JSON.stringify({name:'archforge-draft',services},null,2)
}
