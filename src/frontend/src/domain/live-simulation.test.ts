import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,ingest,removeGraphElements,makeNode,makeEdge,dependencyMode,validate} from './model.ts'
import {templateModel} from './examples.ts'
import {arrivalTimes,defaultArrival} from './arrival.ts'
import {runRequests,createRequestRun,defaultRequestSettings,type RequestSettings} from './request-simulation.ts'
import {simulate,freshState} from './simulation.ts'
import {defaultJourneys} from './journey-model.ts'
import {replayInterventions} from './interventions.ts'
const cfg=(settings:Partial<RequestSettings>={}):RequestSettings=>({...defaultRequestSettings(),endpointId:'ep1',...settings})
const balanced=()=>{const m=templateModel('failover');m.faults=[];m.workload.users=100;m.workload.interactions=1;m.workload.endpoints=[m.workload.endpoints[0]!];return m}
const chain=()=>{const m=initial();delete m.exampleId;m.workload.endpoints=[m.workload.endpoints[0]!];m.workload.users=100;m.workload.interactions=1;m.nodes=['source','api','database'].map((k,i)=>makeNode(k as 'source'|'api'|'database',i*250,0,'n'+i));m.edges=[makeEdge('n0','n1','a'),makeEdge('n1','n2','b')];return ingest(m)}
test('14h: removed required DB edge fails exactly half of a balanced burst and continuous workload',()=>{
 const m=balanced(),damaged=removeGraphElements(m,[],['api-a-db'])
 assert.equal(dependencyMode(damaged.nodes.find(n=>n.id==='api-a')!,damaged.edges),'required')
 const r=runRequests(damaged,cfg({mode:'burst',count:100}))
 assert.equal(r.metrics.success,50);assert.equal(r.metrics.failed,50);assert.equal(r.traces.filter(t=>t.code===503).length,50)
 assert.ok(r.traces.filter(t=>t.code===503).every(t=>!t.spans.some(s=>s.edgeId==='api-b-db')))
 const continuous=simulate(damaged);assert.equal(continuous.completed,50);assert.equal(continuous.failed,50)
 assert.equal(ingest(damaged).nodes.find(n=>n.id==='api-a')!.data.config.dependencyMode,'required')
})
test('14h: migrated legacy failover with an already deleted edge retains known template dependency',()=>{
 const m=balanced();m.edges=m.edges.filter(e=>e.id!=='api-a-db');m.nodes.forEach(n=>delete n.data.config.dependencyMode)
 const migrated=ingest(m);assert.equal(runRequests(migrated,cfg({mode:'burst'})).metrics.success,50)
})
test('14j: optional deep health check routes around missing DB, both engines',()=>{
 const m=removeGraphElements(balanced(),[],['api-a-db']);m.nodes.find(n=>n.id==='lb')!.data.config.deepHealthCheck=true
 const r=runRequests(m,cfg({mode:'burst',count:100}));assert.equal(r.metrics.success,100);assert.ok(!r.spans.some(s=>s.edgeId==='lb-api-a'))
 const fluid=simulate(m);assert.equal(fluid.completed,100);assert.equal(fluid.edge['lb-api-a'],0)
 m.nodes.find(n=>n.id==='db')!.data.config.enabled=false
 assert.equal(runRequests(m,cfg()).metrics.failed,1);assert.equal(simulate(m).failed,100)
})
test('14h: explicit local API valid and optional fallback never fabricates required response',()=>{
 const m=chain(),api=m.nodes[1]!;api.data.config.dependencyMode='optional';m.nodes[2]!.data.config.enabled=false
 assert.equal(runRequests(m,cfg()).metrics.success,1);assert.equal(simulate(m).completed,100)
 api.data.config.dependencyMode='required';assert.equal(runRequests(m,cfg()).metrics.failed,1)
 api.data.config.dependencyMode='local';assert.equal(runRequests(m,cfg()).metrics.success,1);assert.ok(!runRequests(m,cfg()).spans.some(s=>s.edgeId==='b'))
 assert.ok(validate({...m,nodes:m.nodes.map(n=>n.id===api.id?{...n,data:{...n.data,config:{...n.data.config,dependencyMode:'bad'}}}:n)}).length)
})
test('14h: continuous missing cache miss route rejects misses and POST cannot hit',()=>{
 const m=chain();m.nodes[1]!.data.kind='cache';m.nodes[1]!.data.config.hitRate=100;m.edges.pop()
 assert.equal(simulate(m).completed,100)
 m.workload.endpoints[0]!.method='POST';assert.equal(simulate(m).completed,0);assert.equal(simulate(m).failed,100)
})
test('14b: fixed batches of 2 every 500 ms and random batches honor range and seed',()=>{
 const fixed={...defaultArrival(),pattern:'fixed' as const,batchSize:2,intervalMs:500}
 assert.deepEqual(arrivalTimes(5,0,42,fixed),[0,0,500,500,1000]);assert.equal(arrivalTimes(100,0,42,fixed).at(-1),24500)
 const random={...defaultArrival(),pattern:'random' as const,minBatch:5,maxBatch:10,intervalMs:250}
 const times=arrivalTimes(100,0,42,random);assert.deepEqual(times,arrivalTimes(100,0,42,random));assert.notDeepEqual(times,arrivalTimes(100,0,43,random))
 const groups=new Map<number,number>();for(const t of times)groups.set(t,(groups.get(t)??0)+1)
 assert.ok([...groups.values()].slice(0,-1).every(n=>n>=5&&n<=10));assert.equal(times.length,100)
 assert.throws(()=>arrivalTimes(100,0,42,{...random,minBatch:11}),/arrivalInvalid/)
 assert.throws(()=>arrivalTimes(1000,0,42,{...fixed,batchSize:1,intervalMs:60000}),/arrivalDurationLimit/)
})
test('14b: group arrivals drive engine timestamps and interleave mixed profile users without changing IDs',()=>{
 const m=chain(),arrival={...defaultArrival(),pattern:'fixed' as const,batchSize:2,intervalMs:500}
 const r=runRequests(m,cfg({mode:'burst',count:5,arrival}));assert.deepEqual(r.traces.map(t=>t.start),[0,0,500,500,1000])
 const commerce=templateModel('ecommerceCheckout'),profiles=defaultJourneys(commerce.workload.endpoints),result=runRequests(commerce,cfg({mode:'journey',journeys:profiles,arrival:{...arrival,batchSize:10,intervalMs:50}}))
 assert.equal(result.sessions?.length,100);assert.equal(result.metrics.journey?.planned,370);assert.equal(result.metrics.success,370)
 assert.equal(new Set(result.sessions!.filter(s=>s.start===0).map(s=>s.profile)).size,3)
})
test('14c: incremental execution matches batch with no interventions, no fake future results',()=>{
 const m=chain(),settings=cfg({mode:'burst',count:10,arrival:{...defaultArrival(),pattern:'fixed',batchSize:2,intervalMs:50}})
 const run=createRequestRun(m,settings)
 run.advance(0);assert.equal(run.snapshot().metrics.success,0);assert.equal(run.snapshot().metrics.pending,10)
 run.advance(60);assert.equal(run.snapshot().metrics.success,2);assert.ok(run.snapshot().live)
 run.advance(run.horizon);assert.equal(run.done(),true);assert.deepEqual(run.snapshot(),runRequests(m,settings))
})
test('14d/e: node outages mid-run preserve completed history and later users recover',()=>{
 const m=chain(),before=JSON.stringify(m),run=createRequestRun(m,cfg({mode:'burst',count:6,arrival:{...defaultArrival(),pattern:'fixed',batchSize:2,intervalMs:100}}))
 run.advance(50);assert.equal(run.snapshot().metrics.success,2)
 run.intervene({targetType:'node',targetId:'n2',offline:true});run.advance(150)
 assert.equal(run.snapshot().metrics.success,2);assert.equal(run.snapshot().metrics.failed,2)
 run.intervene({targetType:'node',targetId:'n2',offline:false});run.advance(run.horizon)
 const r=run.snapshot();assert.equal(r.metrics.success,4);assert.equal(r.metrics.failed,2);assert.deepEqual(r.incidents?.map(x=>[x.atMs,x.offline]),[[50,true],[150,false]]);assert.equal(JSON.stringify(m),before)
 assert.equal(replayInterventions(r.incidents!,100).nodes.has('n2'),true);assert.equal(replayInterventions(r.incidents!,200).nodes.has('n2'),false)
})
test('14i: cut and recover a link in flight does not retroactively deliver a lost request',()=>{
 const m=chain();m.edges[1]!.data.networkMs=100
 const run=createRequestRun(m,cfg({mode:'burst',count:2,spreadMs:300,timeoutMs:1000}))
 run.advance(50);run.intervene({targetType:'edge',targetId:'b',offline:true});run.advance(70);run.intervene({targetType:'edge',targetId:'b',offline:false});run.advance(run.horizon)
 const r=run.snapshot();assert.deepEqual(r.traces.map(t=>t.code),[504,200]);assert.ok(r.traces[0]!.spans.some(s=>s.edgeId==='b'&&s.code===504));assert.equal(r.metrics.failed,1)
})
test('14d: interrupted processing or upstream return cannot resurrect on restore',()=>{
 const m=chain();m.nodes[2]!.data.config.serviceMs=100
 const run=createRequestRun(m,cfg({mode:'burst',count:2,spreadMs:250,timeoutMs:1000}))
 run.advance(50);run.intervene({targetType:'node',targetId:'n1',offline:true});run.advance(70);run.intervene({targetType:'node',targetId:'n1',offline:false});run.advance(run.horizon)
 assert.deepEqual(run.snapshot().traces.map(t=>t.code),[504,200])
})
test('14d: continuous overrides preserve clock and edited architecture is unchanged',()=>{
 const m=chain(),before=JSON.stringify(m),base=simulate(m,freshState()),broken=simulate(m,base.state,1,undefined,{nodes:new Set(['n2']),edges:new Set()}),restored=simulate(m,broken.state)
 assert.equal(base.completed,100);assert.equal(broken.failed,100);assert.equal(restored.completed,100);assert.equal(restored.state.clock,3);assert.equal(JSON.stringify(m),before)
})
test('14f: checkout buyer includes reservation, order and payment; payment outage only impacts buyers',()=>{
 const m=templateModel('ecommerceCheckout'),profiles=defaultJourneys(m.workload.endpoints)
 const buyer=profiles.at(-1)!;assert.deepEqual(buyer.steps.map(x=>x.endpointId),['login','catalog','detail','cart','inventory','orders','payment'])
 const a=runRequests(m,cfg({mode:'journey',journeys:profiles}));assert.equal(a.metrics.journey?.success,100)
 m.nodes.find(n=>n.id==='payment')!.data.config.enabled=false
 const b=runRequests(m,cfg({mode:'journey',journeys:profiles}));assert.equal(b.metrics.journey?.success,90);assert.equal(b.metrics.journey?.failed,10)
 assert.equal(b.metrics.success,360)
})
