import {initial,gatewayExample,ingest,makeNode,makeEdge,exampleIds,type ExampleId,type Model,type Kind,type FlowNode,type FlowEdge} from './model.ts'
import {labModel} from './resilience-labs.ts'
import type {Key} from '../locales/dict'
export {exampleIds}
export const exampleGroups=['fundamentals','distributed','async','data','delivery','resilience'] as const
export type ExampleGroup=typeof exampleGroups[number]
export const exampleGroupLabels:Record<ExampleGroup,Key>={fundamentals:'exampleGroupFundamentals',distributed:'exampleGroupDistributed',async:'exampleGroupAsync',data:'exampleGroupData',delivery:'exampleGroupDelivery',resilience:'exampleGroupResilience'}
export interface Example {id:ExampleId;group:ExampleGroup;title:Key;summary:Key;flow:Key;steps:Key;observe:Key;useWhen:Key;limits:Key;concept?:Key[];conceptHint?:Key}
const described=(id:ExampleId,group:ExampleGroup,prefix:string,title?:Key,summary?:Key,concept?:Key[]):Example=>({
 id,group,title:title??(`example${prefix}Title` as Key),summary:summary??(`example${prefix}Summary` as Key),
 flow:`example${prefix}Flow` as Key,steps:`example${prefix}Steps` as Key,observe:`example${prefix}Observe` as Key,
 useWhen:`example${prefix}When` as Key,limits:`example${prefix}Limits` as Key,
 ...(concept?{concept,conceptHint:`example${prefix}Concept` as Key}:{})
})
export const examples:Example[]=[
 described('web','distributed','Web'),
 described('monolith','fundamentals','Monolith',undefined,undefined,['conceptHttp','conceptBusiness','conceptPersistence']),
 described('layered','fundamentals','Layered',undefined,undefined,['conceptPresentation','conceptServices','conceptPersistence']),
 described('hexagonal','fundamentals','Hexagonal',undefined,undefined,['conceptInbound','conceptPortsCore','conceptOutbound']),
 described('clean','fundamentals','Clean',undefined,undefined,['conceptFrameworks','conceptUseCases','conceptEntities']),
 described('modularMonolith','fundamentals','Modular',undefined,undefined,['conceptCatalog','conceptOrders','conceptSharedInfra']),
 described('microservices','distributed','Microservices'),
 described('ecommerceMicroservices','distributed','Ecommerce'),
 described('ecommerceCheckout','distributed','Checkout'),
 described('gateway','distributed','Gateway'),
 described('gatewayChain','distributed','Chain'),
 described('eventDriven','async','Event'),
 described('cqrs','data','Cqrs'),
 described('cacheAside','data','Cache'),
 described('replicas','data','Replica','labReplicas','labReplicasHint'),
 described('shards','data','Shard','labShards','labShardsHint'),
 described('cdnStatic','delivery','Cdn'),
 described('rateLimited','delivery','Rate'),
 described('failover','resilience','Failover','labFailover','labFailoverHint'),
 described('breaker','resilience','Breaker','labBreaker','labBreakerHint')
]
function named(kind:Kind,x:number,y:number,id:string,label:string,technology?:string):FlowNode{
 const n=makeNode(kind,x,y,id);n.data.label=label;if(technology)n.data.technology=technology;return n
}
function graph(id:ExampleId,title:string,nodes:FlowNode[],edges:FlowEdge[]):Model{
 const m=initial();m.exampleId=id;m.title=title;m.workload.users=150;m.workload.interactions=1;m.nodes=nodes;m.edges=edges;return m
}
const link=(a:string,b:string,policy:Partial<FlowEdge['data']>={}):FlowEdge=>{const e=makeEdge(a,b,`${a}-${b}`);Object.assign(e.data,policy);return e}
const clients=(y=140)=>named('source',0,y,'clients','Clients')
const singleApi=(id:ExampleId,title:string,label:string):Model=>graph(id,title,[clients(),named('api',280,140,'app',label),named('database',560,140,'db','Application DB')],[link('clients','app'),link('app','db')])
function readsOnly(m:Model,path='/api/products'){m.workload.endpoints=[{...m.workload.endpoints[0]!,path,weight:100}];return m}
export function templateModel(id:ExampleId):Model{
 if(id==='web')return initial()
 if(id==='gateway')return gatewayExample()
 if(id==='failover'||id==='breaker'||id==='replicas'||id==='shards')return labModel(id)
 if(id==='gatewayChain'){
  const m=initial();m.exampleId=id;m.title='Load balancer + API Gateway';m.workload.users=180
  m.nodes=[clients(),makeNode('gateway',275,140,'lb'),makeNode('apiGateway',550,140,'gw'),named('api',825,0,'api-a','API A'),named('api',825,280,'api-b','API B'),makeNode('database',1100,140,'db')]
  m.edges=[makeEdge('clients','lb'),makeEdge('lb','gw'),makeEdge('gw','api-a'),makeEdge('gw','api-b'),makeEdge('api-a','db'),makeEdge('api-b','db')]
  return ingest(m)
 }
 if(id==='monolith')return ingest(singleApi(id,'Monolithic architecture','Monolith API'))
 if(id==='layered')return ingest(singleApi(id,'Layered architecture','Layered application'))
 if(id==='hexagonal')return ingest(singleApi(id,'Hexagonal architecture','Ports & adapters app'))
 if(id==='clean')return ingest(singleApi(id,'Clean architecture','Clean architecture app'))
 if(id==='modularMonolith')return ingest(singleApi(id,'Modular monolith','Modular application'))
 if(id==='microservices')return ingest(graph(id,'Microservices architecture',[
  clients(),named('apiGateway',260,140,'gw','API Gateway'),named('api',520,0,'products','Catalog service'),named('api',520,280,'orders','Orders service'),named('database',780,0,'catalog-db','Catalog DB'),named('database',780,280,'orders-db','Orders DB')
 ],[link('clients','gw'),link('gw','products',{method:'GET',path:'/api/products'}),link('gw','orders',{method:'POST',path:'/api/orders'}),link('products','catalog-db'),link('orders','orders-db')]))
 if(id==='ecommerceMicroservices'){
  const resource=(n:FlowNode,cores:number,memoryMb:number)=>{Object.assign(n.data.config,{inherit:false,resources:{cores,memoryMb,os:'Linux'}});return n}
  const m=graph(id,'E-commerce — microservices',[
   clients(270),resource(named('apiGateway',260,270,'gw','API Gateway'),2,2048),
   resource(named('api',520,0,'auth','Auth service'),2,2048),resource(named('database',780,0,'users-db','Users DB'),2,4096),
   resource(named('api',520,180,'catalog','Catalog service'),2,4096),resource(named('database',780,180,'catalog-db','Catalog DB'),2,4096),
   resource(named('api',520,360,'cart','Cart service'),2,2048),resource(named('database',780,360,'cart-db','Cart store','Redis · key-value store'),1,1024),
   resource(named('api',520,540,'orders','Order service'),4,4096),resource(named('database',780,540,'orders-db','Orders DB'),2,4096)
  ],[link('clients','gw'),link('gw','auth',{method:'POST',path:'/api/auth/login'}),link('gw','catalog',{method:'GET',path:'/api/products'}),makeEdge('gw','catalog','gw-catalog-detail'),link('gw','cart',{method:'POST',path:'/api/cart'}),link('gw','orders',{method:'POST',path:'/api/orders'}),link('auth','users-db'),link('catalog','catalog-db'),link('cart','cart-db'),link('orders','orders-db')])
  Object.assign(m.edges[3]!.data,{method:'GET',path:'/api/products/15'})
  const ep=m.workload.endpoints[0]!
  m.workload.endpoints=[
   {...ep,id:'login',method:'POST',path:'/api/auth/login',weight:20,complexity:2},
   {...ep,id:'catalog',method:'GET',path:'/api/products',weight:40},
   {...ep,id:'detail',method:'GET',path:'/api/products/15',weight:25},
   {...ep,id:'cart',method:'POST',path:'/api/cart',weight:10},
   {...ep,id:'orders',method:'POST',path:'/api/orders',weight:5,complexity:2}
  ]
  // Redis here is the authoritative conceptual key-value store, not cache-aside.
  Object.assign(m.nodes.find(n=>n.id==='cart-db')!.data.config,{cpuMs:1,serviceMs:3,baseMb:128})
  return ingest(m)
 }
 if(id==='ecommerceCheckout'){
  const m=templateModel('ecommerceMicroservices');m.exampleId=id;m.title='E-commerce — inventory & payments'
  // Optional frontend hop; all requests still use the gateway. Two new operations/services.
  m.nodes.forEach(n=>{if(n.id!=='clients')n.position.x+=250})
  const web=named('api',250,270,'web','Web application','HTTP frontend');m.nodes.push(web)
  m.edges=m.edges.filter(e=>e.id!=='clients-gw');m.edges.push(link('clients','web'),link('web','gw'))
  const add=(id:string,label:string,store:string,path:string,y:number)=>{
   const api=named('api',770,y,id,label),db=named('database',1030,y,id+'-db',store)
   m.nodes.push(api,db);m.edges.push(link('gw',id,{method:'POST',path}),link(id,db.id))
   m.workload.endpoints.push({...m.workload.endpoints[4]!,id,method:'POST',path,weight:5})
  }
  add('inventory','Inventory service','Stock DB','/api/inventory/reservations',720)
  add('payment','Payment service','Payment ledger','/api/payments',900)
  return ingest(m)
 }
 if(id==='eventDriven'){
  const m=graph(id,'Event-driven processing',[clients(),named('api',260,140,'producer','Orders API'),named('queue',520,140,'broker','Event queue'),named('worker',780,140,'consumer','Order consumer'),named('database',1040,140,'db','Orders DB')],[link('clients','producer'),link('producer','broker'),link('broker','consumer'),link('consumer','db')])
  m.workload.endpoints=[{...m.workload.endpoints[1]!,weight:100}];m.nodes.find(n=>n.id==='broker')!.data.config.limitRps=100;return ingest(m)
 }
 if(id==='cqrs')return ingest(graph(id,'CQRS — read/write paths',[clients(),named('apiGateway',260,140,'router','Read / write routing'),named('api',520,0,'query','Query handler'),named('api',520,280,'command','Command handler'),named('database',780,140,'db','Shared data store')],[link('clients','router'),link('router','query',{method:'GET',path:'/api/products'}),link('router','command',{method:'POST',path:'/api/orders'}),link('query','db'),link('command','db')]))
 if(id==='cacheAside')return ingest(readsOnly(graph(id,'Read cache — cache-aside approximation',[clients(),named('api',260,140,'app','Read API'),named('cache',520,140,'cache','Redis read cache'),named('database',780,140,'db','Products DB')],[link('clients','app'),link('app','cache'),link('cache','db',{route:'miss'})])))
 if(id==='cdnStatic')return ingest(readsOnly(graph(id,'CDN + object storage',[clients(),named('cdn',280,140,'cdn','Edge CDN'),named('storage',560,140,'origin','Object storage')],[link('clients','cdn'),link('cdn','origin',{route:'miss'})]),'/assets/catalog.webp'))
 if(id==='rateLimited'){
  const m=graph(id,'API rate limiting',[clients(),named('rateLimiter',260,140,'limiter','Rate limiter'),named('api',520,140,'app','Protected API'),named('database',780,140,'db','Application DB')],[link('clients','limiter'),link('limiter','app'),link('app','db')])
  m.nodes[1]!.data.config.policyRps=100;return ingest(m)
 }
 throw Error('invalidDocument')
}
