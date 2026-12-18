import {defaultBreaker,defaultReplica,defaultShard,validBreaker,validReplica,validShard,cleanBreaker,cleanReplica,cleanShard,validFault,cleanFault,type BreakerConfig,type ReplicaConfig,type ShardConfig,type FaultEvent} from './resilience-model.ts'
import {validCalibration,cleanCalibration,validCosts,cleanCosts,type Template,type Calibration,type CostSettings} from './planning-model.ts'
export const kinds = ['source','gateway','apiGateway','rateLimiter','api','cache','database','queue','worker','cdn','storage','circuitBreaker','replicaRouter','shardRouter','sink'] as const
export type Kind = typeof kinds[number]
export interface Resources { cores: number; memoryMb: number; os: string }
export interface Endpoint { id: string; method: string; path: string; weight: number; calls: number; complexity: number; client:string; credentialsPct:number; durationFactor:number; shardKey?:string }
export interface Workload { users: number; interactions: number; endpoints: Endpoint[] }
export type BalanceStrategy = 'roundRobin'|'weightedRoundRobin'|'leastConnections'
export type RateScope = 'global'|'client'
export type DependencyMode='required'|'optional'|'local'
export interface Config {
  inherit: boolean; resources: Resources; cpuMs: number; serviceMs: number; baseMb: number;
  requestMb: number; limitRps: number; hitRate: number; queueLimit: number; enabled: boolean; healthy:boolean; healthCheck:boolean; strategy:BalanceStrategy; authRequired:boolean; policyRps:number; rateScope:RateScope; dependencyMode?:DependencyMode; deepHealthCheck?:boolean; calibration?:Calibration; breaker?:BreakerConfig; replica?:ReplicaConfig; shard?:ShardConfig;
}
export interface FlowNode { id: string; type: 'component'; position: { x: number; y: number }; data: { kind: Kind; label: string; technology: string; config: Config } }
export type Route = 'all'|'hit'|'miss'
export interface FlowEdge { id: string; type: 'traffic'; source: string; target: string; data: { weight: number; route: Route; networkMs: number; method:string; path:string; fallback:boolean; replicaRole?:'primary'|'replica'; lagMs?:number; shardIndex?:number } }
export const exampleIds=['web','gateway','gatewayChain','failover','breaker','replicas','shards','monolith','layered','hexagonal','clean','modularMonolith','microservices','ecommerceMicroservices','ecommerceCheckout','eventDriven','cqrs','cacheAside','cdnStatic','rateLimited'] as const
export type ExampleId=typeof exampleIds[number]
export interface Model { version: 1; title: string; resources: Resources; workload: Workload; nodes: FlowNode[]; edges: FlowEdge[]; templates?:Template[]; costs?:CostSettings; faults?:FaultEvent[]; exampleId?:ExampleId }
export interface Entry { kind: Kind; label: string; technology: string; icon: string; color: string; cpu: number; service: number; base: number; limit: number }
export const catalog: Entry[] = [
 {kind:'source',label:'Traffic',technology:'HTTP clients',icon:'i-lucide-users',color:'#8b8dfa',cpu:0,service:0,base:0,limit:0},
 {kind:'gateway',label:'Load balancer',technology:'Nginx',icon:'i-lucide-network',color:'#a78bfa',cpu:.15,service:1,base:64,limit:0},
 {kind:'apiGateway',label:'API Gateway',technology:'Kong / API Gateway',icon:'i-lucide-shield',color:'#8b5cf6',cpu:.4,service:2,base:128,limit:0},
 {kind:'rateLimiter',label:'Rate limiter',technology:'Rate limiting',icon:'i-lucide-gauge',color:'#f97316',cpu:.1,service:1,base:32,limit:0},
 {kind:'api',label:'Backend API',technology:'.NET / ASP.NET Core',icon:'i-lucide-server',color:'#60a5fa',cpu:4,service:20,base:256,limit:0},
 {kind:'cache',label:'Cache',technology:'Redis',icon:'i-lucide-zap',color:'#fb923c',cpu:.25,service:1,base:128,limit:0},
 {kind:'database',label:'Database',technology:'PostgreSQL',icon:'i-lucide-database',color:'#34d399',cpu:7,service:15,base:512,limit:0},
 {kind:'queue',label:'Message queue',technology:'RabbitMQ',icon:'i-lucide-list-ordered',color:'#f5b942',cpu:.4,service:2,base:256,limit:800},
 {kind:'worker',label:'Background worker',technology:'.NET Worker',icon:'i-lucide-cpu',color:'#38bdf8',cpu:12,service:80,base:256,limit:0},
 {kind:'cdn',label:'CDN',technology:'Edge cache',icon:'i-lucide-globe',color:'#2dd4bf',cpu:.15,service:2,base:32,limit:0},
 {kind:'storage',label:'Object storage',technology:'S3 compatible',icon:'i-lucide-hard-drive',color:'#c084fc',cpu:3,service:50,base:128,limit:0},
 {kind:'circuitBreaker',label:'Circuit breaker',technology:'Circuit breaker',icon:'i-lucide-shield-alert',color:'#f472b6',cpu:.15,service:1,base:32,limit:0},
 {kind:'replicaRouter',label:'Read/write router',technology:'Primary / read replicas',icon:'i-lucide-database-backup',color:'#34d399',cpu:.2,service:1,base:64,limit:0},
 {kind:'shardRouter',label:'Shard router',technology:'Hash partitioning',icon:'i-lucide-split',color:'#22d3ee',cpu:.2,service:1,base:64,limit:0},
 {kind:'sink',label:'Response',technology:'Terminal',icon:'i-lucide-check-circle',color:'#a3a3a3',cpu:0,service:0,base:0,limit:0}
]
export const uid = ():string => globalThis.crypto.randomUUID()
export const entry = (kind:Kind) => catalog.find(e => e.kind === kind)!
export const defaults = (kind:Kind):Config => { const e=entry(kind); return {inherit:true,resources:{cores:4,memoryMb:8192,os:'Linux'},cpuMs:e.cpu,serviceMs:e.service,baseMb:e.base,requestMb:.5,limitRps:e.limit,hitRate:80,queueLimit:10000,enabled:true,healthy:true,healthCheck:true,strategy:'weightedRoundRobin',authRequired:false,policyRps:0,rateScope:'global',...(kind==='circuitBreaker'?{breaker:defaultBreaker()}:{}),...(kind==='replicaRouter'?{replica:defaultReplica()}:{}),...(kind==='shardRouter'?{shard:defaultShard()}:{})} }
export const makeNode = (kind:Kind,x:number,y:number,id:string=uid()):FlowNode => {const e=entry(kind);return {id,type:'component',position:{x,y},data:{kind,label:e.label,technology:e.technology,config:defaults(kind)}}}
export const makeEdge = (source:string,target:string,id:string=uid()):FlowEdge => ({id,type:'traffic',source,target,data:{weight:1,route:'all',networkMs:1,method:'*',path:'*',fallback:false}})
export const initial = ():Model => ({
 version:1,title:'Web application',exampleId:'web',resources:{cores:4,memoryMb:8192,os:'Linux'},workload:{users:300,interactions:2,endpoints:[{id:'ep1',method:'GET',path:'/api/products',weight:80,calls:1,complexity:1,client:'Web',credentialsPct:100,durationFactor:1},{id:'ep2',method:'POST',path:'/api/orders',weight:20,calls:1,complexity:2,client:'Web',credentialsPct:100,durationFactor:3}]},
 nodes:[makeNode('source',0,140,'traffic'),makeNode('gateway',245,140,'lb'),makeNode('api',490,0,'api1'),makeNode('api',490,280,'api2'),makeNode('database',735,140,'db')],
 edges:[makeEdge('traffic','lb','e1'),makeEdge('lb','api1','e2'),makeEdge('lb','api2','e3'),makeEdge('api1','db','e4'),makeEdge('api2','db','e5')]
})
// A saved draft is a design, not yet a runnable simulation.
export function blankModel(title:string):Model{return {version:1,title,resources:{cores:4,memoryMb:8192,os:'Linux'},workload:{users:100,interactions:1,endpoints:[]},nodes:[],edges:[]}}
const number = (v:unknown,min:number,max:number) => typeof v==='number' && Number.isFinite(v) && v>=min && v<=max
const str = (v:unknown,max=120) => typeof v==='string' && v.length>0 && v.length<=max
const safeId=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!(v in Object.prototype)
const resources = (r:any) => !!r && number(r.cores,1,256) && number(r.memoryMb,128,1048576) && str(r.os,50)
function validConfig(c:Config):boolean{
  if(!c||typeof c.inherit!=='boolean'||typeof c.enabled!=='boolean'||!resources(c.resources)||!number(c.cpuMs,0,60000)||!number(c.serviceMs,0,600000)||!number(c.baseMb,0,1048576)||!number(c.requestMb,0,1048576)||!number(c.limitRps,0,1000000000)||!number(c.hitRate,0,100)||!number(c.queueLimit,0,1000000000)) return false
  if((c.healthy!==undefined&&typeof c.healthy!=='boolean')||(c.healthCheck!==undefined&&typeof c.healthCheck!=='boolean')||(c.strategy!==undefined&&!['roundRobin','weightedRoundRobin','leastConnections'].includes(c.strategy))||(c.authRequired!==undefined&&typeof c.authRequired!=='boolean')||(c.policyRps!==undefined&&!number(c.policyRps,0,1000000000))||(c.rateScope!==undefined&&!['global','client'].includes(c.rateScope)))return false
 if((c.dependencyMode!==undefined&&!['required','optional','local'].includes(c.dependencyMode))||(c.deepHealthCheck!==undefined&&typeof c.deepHealthCheck!=='boolean'))return false
 return (c.calibration===undefined||validCalibration(c.calibration))&&(c.breaker===undefined||validBreaker(c.breaker))&&(c.replica===undefined||validReplica(c.replica))&&(c.shard===undefined||validShard(c.shard))
}
function cleanConfig(c:Config,kind:Kind):Config{
 return {inherit:c.inherit,enabled:c.enabled,resources:{cores:c.resources.cores,memoryMb:c.resources.memoryMb,os:c.resources.os},cpuMs:c.cpuMs,serviceMs:c.serviceMs,baseMb:c.baseMb,requestMb:c.requestMb,limitRps:c.limitRps,hitRate:c.hitRate,queueLimit:c.queueLimit,healthy:c.healthy??true,healthCheck:c.healthCheck??true,strategy:c.strategy??'weightedRoundRobin',authRequired:c.authRequired??false,policyRps:c.policyRps??0,rateScope:c.rateScope??'global',...(c.dependencyMode?{dependencyMode:c.dependencyMode}:{}),...(c.deepHealthCheck!==undefined?{deepHealthCheck:c.deepHealthCheck}:{}),...(c.calibration?{calibration:cleanCalibration(c.calibration)}:{}),...(kind==='circuitBreaker'?{breaker:cleanBreaker(c.breaker??defaultBreaker())}:{}),...(kind==='replicaRouter'?{replica:cleanReplica(c.replica??defaultReplica())}:{}),...(kind==='shardRouter'?{shard:cleanShard(c.shard??defaultShard())}:{})}
}
export function validate(m:unknown,allowDraft=false): string[] {
 const x=m as Model
 if(!x || x.version!==1 || !str(x.title) || !resources(x.resources) || !Array.isArray(x.nodes) || !Array.isArray(x.edges) || !x.workload || !Array.isArray(x.workload.endpoints)) return ['invalidDocument']
 if(x.nodes.length>100 || x.edges.length>300 || x.workload.endpoints.length>100) return ['documentLimit']
 if(!number(x.workload.users,0,10000000)||!number(x.workload.interactions,0,1000)||(!allowDraft&&!x.workload.endpoints.length)) return ['invalidWorkload']
 if(x.exampleId!==undefined&&!exampleIds.includes(x.exampleId))return ['invalidDocument']
 if(x.costs!==undefined&&!validCosts(x.costs))return ['invalidCosts']
 if(x.templates!==undefined){
  if(!Array.isArray(x.templates)||x.templates.length>20)return ['invalidTemplates']
  const templateIds=new Set<string>();for(const item of x.templates){if(!item||!safeId(item.id)||templateIds.has(item.id)||!str(item.name)||!str(item.technology)||!kinds.includes(item.kind)||['source','sink'].includes(item.kind)||!validConfig(item.config))return ['invalidTemplates'];templateIds.add(item.id)}
 }
 const endpoints=new Set<string>()
 for(const e of x.workload.endpoints) {
  if(!e||!safeId(e.id)||endpoints.has(e.id)||!str(e.method,10)||!str(e.path,200)||!number(e.weight,0,10000)||!number(e.calls,1,1000)||!number(e.complexity,.01,1000)) return ['invalidEndpoint']
  if((e.client!==undefined&&!str(e.client,80))||(e.credentialsPct!==undefined&&!number(e.credentialsPct,0,100))||(e.durationFactor!==undefined&&!number(e.durationFactor,.01,1000))||(e.shardKey!==undefined&&(typeof e.shardKey!=='string'||e.shardKey.length>120)))return ['invalidEndpoint']
  endpoints.add(e.id)
 }
 if(!allowDraft&&!x.workload.endpoints.some(e=>e.weight>0)) return ['invalidEndpoint']
 const ids=new Set<string>()
 for(const n of x.nodes){
  if(!n||!safeId(n.id)||ids.has(n.id)||n.type!=='component'||!n.data||!kinds.includes(n.data.kind)||!str(n.data.label)||!str(n.data.technology)||!n.position||!number(n.position.x,-100000,100000)||!number(n.position.y,-100000,100000)) return ['invalidNode']
  const c=n.data.config
  if(!validConfig(c))return ['invalidConfig']
  ids.add(n.id)
 }
 const links=new Set<string>(),pairs=new Set<string>(), byId=new Map(x.nodes.map(n=>[n.id,n]))
 for(const e of x.edges){
  if(!e||!safeId(e.id)||links.has(e.id)||e.type!=='traffic'||!ids.has(e.source)||!ids.has(e.target)||e.source===e.target||!e.data||!number(e.data.weight,.01,10000)||!number(e.data.networkMs,0,600000)||!['all','hit','miss'].includes(e.data.route))return ['invalidEdge']
  if((e.data.method!==undefined&&!['*','GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(e.data.method))||(e.data.path!==undefined&&(!str(e.data.path,200)||!(e.data.path==='*'||e.data.path.startsWith('/'))))||(e.data.fallback!==undefined&&typeof e.data.fallback!=='boolean')||(e.data.replicaRole!==undefined&&!['primary','replica'].includes(e.data.replicaRole))||(e.data.lagMs!==undefined&&!number(e.data.lagMs,0,600000))||(e.data.shardIndex!==undefined&&(!number(e.data.shardIndex,0,31)||!Number.isInteger(e.data.shardIndex))))return ['invalidEdge']
  const isGateway=byId.get(e.source)?.data.kind==='apiGateway'
  const pair=e.source+'\0'+e.target+'\0'+e.data.route+(isGateway?'\0'+(e.data.method??'*')+'\0'+(e.data.path??'*')+'\0'+String(e.data.fallback??false):'')
  if(pairs.has(pair)||byId.get(e.target)?.data.kind==='source'||byId.get(e.source)?.data.kind==='sink')return ['invalidEdge']
  if(e.data.route!=='all'&&!['cache','cdn'].includes(byId.get(e.source)!.data.kind))return ['invalidEdge']
  links.add(e.id);pairs.add(pair)
 }
 if(allowDraft?x.nodes.filter(n=>n.data.kind==='source').length>1:x.nodes.filter(n=>n.data.kind==='source').length!==1) return ['oneSource']
 if(x.faults!==undefined){
  if(!Array.isArray(x.faults)||x.faults.length>32)return ['invalidFault']
  const faultIds=new Set<string>();for(const f of x.faults){if(!validFault(f)||faultIds.has(f.id)||!(f.targetType==='node'?ids:links).has(f.targetId))return ['invalidFault'];faultIds.add(f.id)}
 }
 if(!topological(x))return ['cycle']
 return []
}
export function topological(m:Model): FlowNode[]|null {
 const degree=new Map(m.nodes.map(n=>[n.id,0])),out=new Map<string,string[]>()
 for(const e of m.edges){degree.set(e.target,(degree.get(e.target)??0)+1);out.set(e.source,[...(out.get(e.source)??[]),e.target])}
 const ready=m.nodes.filter(n=>degree.get(n.id)===0), order:FlowNode[]=[]
 for(let i=0;i<ready.length;i++){const n=ready[i]!;order.push(n);for(const id of out.get(n.id)??[]){const d=degree.get(id)!-1;degree.set(id,d);if(d===0)ready.push(m.nodes.find(n=>n.id===id)!)}}
 return order.length===m.nodes.length?order:null
}

export const hasAppDependency=(n:FlowNode)=>n.data.kind==='api'||n.data.kind==='worker'
export function dependencyMode(n:FlowNode,links:readonly FlowEdge[]):DependencyMode {
 return hasAppDependency(n)?n.data.config.dependencyMode??(links.some(e=>e.source===n.id)?'required':'local'):'required'
}
// Capture intent BEFORE removing a dependency; an absent legacy history cannot be reconstructed.
const templateRequired:Partial<Record<ExampleId,readonly string[]>>={
 web:['api1','api2'],gateway:['orders','prod-1','prod-2'],gatewayChain:['api-a','api-b'],failover:['api-a','api-b'],breaker:['api'],microservices:['products','orders'],ecommerceMicroservices:['auth','catalog','cart','orders'],ecommerceCheckout:['web','auth','catalog','cart','orders','inventory','payment'],
 monolith:['app'],layered:['app'],hexagonal:['app'],clean:['app'],modularMonolith:['app'],eventDriven:['producer','consumer'],cqrs:['query','command'],cacheAside:['app'],rateLimited:['app']
}
function withDependencyIntent(n:FlowNode,edges:readonly FlowEdge[],example?:ExampleId):FlowNode{
 if(!hasAppDependency(n)||n.data.config.dependencyMode!==undefined)return n
 return {...n,data:{...n.data,config:{...n.data.config,dependencyMode:example&&templateRequired[example]?.includes(n.id)?'required':dependencyMode(n,edges)}}}
}

// Removing graph elements also removes their incident edges and scheduled faults.
export function removeGraphElements(model:Model,nodeIds:readonly string[],edgeIds:readonly string[]):Model{
 const nodes=new Set(nodeIds),edges=new Set(edgeIds)
 for(const e of model.edges)if(nodes.has(e.source)||nodes.has(e.target))edges.add(e.id)
 return {...model,nodes:model.nodes.filter(n=>!nodes.has(n.id)).map(n=>withDependencyIntent(n,model.edges,model.exampleId)),edges:model.edges.filter(e=>!edges.has(e.id)),...(model.faults?{faults:model.faults.filter(f=>f.targetType==='node'?!nodes.has(f.targetId):!edges.has(f.targetId))}:{})}
}
export function ingest(raw: unknown):Model {
 const issues=validate(raw,true); if(issues.length)throw new Error(issues[0])
 const x=raw as Model
 // Pick known fields rather than keeping untrusted VueFlow options (e.g. CSS, HTML, handlers).
 return {version:1,title:x.title,resources:{cores:x.resources.cores,memoryMb:x.resources.memoryMb,os:x.resources.os},workload:{users:x.workload.users,interactions:x.workload.interactions,endpoints:x.workload.endpoints.map(e=>({id:e.id,method:e.method,path:e.path,weight:e.weight,calls:e.calls,complexity:e.complexity,client:e.client??'Web',credentialsPct:e.credentialsPct??100,durationFactor:e.durationFactor??1,...(e.shardKey!==undefined?{shardKey:e.shardKey}:{})}))},nodes:x.nodes.map(n=>({id:n.id,type:'component',position:{x:n.position.x,y:n.position.y},data:{kind:n.data.kind,label:n.data.label,technology:n.data.technology,config:cleanConfig(withDependencyIntent(n,x.edges,x.exampleId).data.config,n.data.kind)}})),edges:x.edges.map(e=>({id:e.id,type:'traffic',source:e.source,target:e.target,data:{weight:e.data.weight,route:e.data.route,networkMs:e.data.networkMs,method:e.data.method??'*',path:e.data.path??'*',fallback:e.data.fallback??false,...(e.data.replicaRole!==undefined?{replicaRole:e.data.replicaRole}:{}),...(e.data.lagMs!==undefined?{lagMs:e.data.lagMs}:{}),...(e.data.shardIndex!==undefined?{shardIndex:e.data.shardIndex}:{})}})),...(x.templates?{templates:x.templates.map(item=>({id:item.id,name:item.name,kind:item.kind,technology:item.technology,config:cleanConfig(item.config,item.kind)}))}:{}),...(x.costs?{costs:cleanCosts(x.costs)}:{}),...(x.faults?{faults:x.faults.map(cleanFault)}:{}),...(x.exampleId?{exampleId:x.exampleId}:{})}
}
// Reproducible example: two routes, independent API groups, synthetic invalid credentials.
export function gatewayExample():Model{
 const m=initial();m.title='API Gateway demo';m.exampleId='gateway';m.workload.users=400;m.workload.interactions=2
 m.workload.endpoints[0]!.client='Web';m.workload.endpoints[0]!.credentialsPct=95
 m.workload.endpoints[1]!.client='Mobile';m.workload.endpoints[1]!.credentialsPct=80
 const gateway=makeNode('apiGateway',230,130,'api-gateway');gateway.data.config.authRequired=true;gateway.data.config.policyRps=700
 const products=makeNode('gateway',475,0,'products-lb');products.data.label='Products LB'
 const orders=makeNode('api',475,320,'orders');orders.data.label='Orders API'
 const api1=makeNode('api',720,0,'prod-1');api1.data.label='Products API 1'
 const api2=makeNode('api',720,160,'prod-2');api2.data.label='Products API 2'
 api2.data.config.serviceMs=160
 const db=makeNode('database',965,155,'database')
 m.nodes=[makeNode('source',0,130,'clients'),gateway,products,orders,api1,api2,db]
 const productRoute=makeEdge(gateway.id,products.id,'route-products'),orderRoute=makeEdge(gateway.id,orders.id,'route-orders')
 productRoute.data.method='GET';productRoute.data.path='/api/products';orderRoute.data.method='POST';orderRoute.data.path='/api/orders'
 m.edges=[makeEdge('clients',gateway.id,'in'),productRoute,orderRoute,makeEdge(products.id,api1.id,'lb1'),makeEdge(products.id,api2.id,'lb2'),makeEdge(api1.id,db.id,'db1'),makeEdge(api2.id,db.id,'db2'),makeEdge(orders.id,db.id,'db3')]
 return m
}
