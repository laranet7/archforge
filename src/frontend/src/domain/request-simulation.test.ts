import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,makeNode,makeEdge,type Kind,type Model} from './model.ts'
import {compareRequests,defaultRequestSettings,runRequests,requestEligibility,type RequestSettings} from './request-simulation.ts'
function chain(...kinds:Kind[]):Model {
 const m=initial();m.workload.endpoints=[m.workload.endpoints[0]!];m.nodes=kinds.map((kind,i)=>makeNode(kind,i*200,0,'n'+i));m.edges=m.nodes.slice(1).map((n,i)=>makeEdge(m.nodes[i]!.id,n.id,'e'+i));return m
}
const settings=(overrides:Partial<RequestSettings>={}):RequestSettings=>({...defaultRequestSettings(),endpointId:'ep1',...overrides})
test('00011 A/B: exact outbound and return spans, no reverse model edge',()=>{
 const m=chain('source','api','database'),result=runRequests(m,settings()),trace=result.traces[0]!
 assert.equal(trace.code,200);assert.equal(trace.end,39);assert.equal(result.metrics.p95,39)
 assert.deepEqual(trace.spans.filter(s=>s.edgeId).map(s=>[s.edgeId,s.phase]),[['e0','request'],['e1','request'],['e1','response'],['e0','response']])
 assert.equal(m.edges.length,2);assert.equal(trace.spans.at(-1)?.phase,'complete')
})
test('00011 C/D: 100 simultaneous requests and quantiles model CPU contention',()=>{
 const m=chain('source','api','database'),r=runRequests(m,settings({mode:'burst',count:100}))
 assert.equal(r.traces.length,100);assert.ok(r.traces.every(t=>t.start===0&&t.code===200));assert.ok(r.metrics.p99!>r.metrics.p50!);assert.ok(r.traces.some(t=>t.spans.some(s=>s.phase==='wait')))
 assert.equal(r.metrics.p50,[...r.traces.map(t=>t.end)].sort((a,b)=>a-b)[49]);assert.equal(r.metrics.success,100)
})
test('spread schedules distinct request start times; single ignores burst parameters',()=>{
 const m=chain('source','api'),r=runRequests(m,settings({mode:'burst',count:3,spreadMs:100}))
 assert.deepEqual(r.traces.map(t=>t.start),[0,50,100]);assert.equal(runRequests(m,settings({count:100,spreadMs:100})).traces.length,1)
})
test('timeouts are not successes or latency percentiles; no post-deadline return',()=>{
 const r=runRequests(chain('source','api','database'),settings({timeoutMs:10}))
 assert.equal(r.metrics.timeouts,1);assert.equal(r.metrics.p99,null);assert.equal(r.traces[0]!.end,10);assert.ok(r.spans.every(s=>s.end<=10))
})
test('a disabled component returns 503 on the same edge',()=>{
 const m=chain('source','api');m.nodes[1]!.data.config.enabled=false
 const r=runRequests(m,settings());assert.equal(r.traces[0]!.code,503);assert.equal(r.traces[0]!.end,2);assert.equal(r.spans.find(s=>s.phase==='response')?.code,503)
})
test('cache hit skips DB and write never uses a cache hit',()=>{
 const m=chain('source','api','cache','database');m.edges[2]!.data.route='miss'
 const cold=runRequests(m,settings({cache:'cold'})),warm=runRequests(m,settings({cache:'warm'}))
 assert.equal(cold.metrics.misses,1);assert.equal(warm.metrics.hits,1);assert.ok(warm.metrics.p50!<cold.metrics.p50!);assert.ok(!warm.spans.some(s=>s.edgeId==='e2'))
 m.workload.endpoints[0]!.method='POST';const write=runRequests(m,settings({cache:'warm'}));assert.equal(write.metrics.hits,0);assert.equal(write.metrics.misses,1);assert.ok(write.spans.some(s=>s.edgeId==='e2'))
})
test('cache miss without a dependency does not manufacture a successful response',()=>{
 const m=chain('source','cache');assert.equal(runRequests(m,settings({cache:'cold'})).traces[0]!.code,503);assert.equal(runRequests(m,settings({cache:'warm'})).traces[0]!.code,200)
})
test('queue ACK returns before worker completion; no fake worker HTTP response',()=>{
 const m=chain('source','api','queue','worker','database'),r=runRequests(m,settings()),tr=r.traces[0]!
 assert.equal(tr.code,202);assert.equal(tr.job,'completed');assert.equal(r.metrics.jobsCompleted,1);assert.ok(r.duration>tr.end);assert.ok(tr.spans.some(s=>s.phase==='jobComplete'));assert.ok(!tr.spans.some(s=>s.job&&s.phase==='response'));assert.ok(!tr.spans.some(s=>s.edgeId==='e2'&&s.phase==='response'))
})
test('queue overload and failed job remain distinct from accepted HTTP requests',()=>{
 const m=chain('source','queue','worker');m.nodes[1]!.data.config.queueLimit=1;m.nodes[1]!.data.config.limitRps=1;m.nodes[2]!.data.config.enabled=false
 const r=runRequests(m,settings({mode:'burst',count:8}))
 assert.ok(r.metrics.accepted>0&&r.metrics.failed>0);assert.equal(r.metrics.jobsFailed,r.metrics.accepted)
})
test('API Gateway routes method/path, synthesizes 401 and applies fixed-window quota',()=>{
 const m=chain('source','apiGateway','api');m.edges[1]!.data.method='GET';m.edges[1]!.data.path='/api/products'
 m.nodes[1]!.data.config.authRequired=true;m.workload.endpoints[0]!.credentialsPct=0
 assert.equal(runRequests(m,settings()).traces[0]!.code,401)
 m.workload.endpoints[0]!.credentialsPct=100;m.nodes[1]!.data.config.policyRps=1
 const r=runRequests(m,settings({mode:'burst',count:3}));assert.equal(r.metrics.success,1);assert.equal(r.traces.filter(t=>t.code===429).length,2)
 m.workload.endpoints[0]!.path='/other';assert.equal(runRequests(m,settings()).traces[0]!.code,404)
})
test('resource constraints: RAM, CPU and configurable RPS affect results',()=>{
 const m=chain('source','api');m.nodes[1]!.data.config.inherit=false;m.nodes[1]!.data.config.resources={cores:1,memoryMb:128,os:'Linux'};assert.equal(runRequests(m,settings()).traces[0]!.code,503)
 m.nodes[1]!.data.config.resources.memoryMb=8192;m.nodes[1]!.data.config.limitRps=10
 const r=runRequests(m,settings({mode:'burst',count:3}));assert.equal(r.metrics.p99,222)
})
test('link loss on either direction is a timeout, not a fake 503',()=>{
 const m=chain('source','api');m.faults=[{id:'f1',targetType:'edge',targetId:'e0',kind:'loss',startSec:0,durationSec:1,value:100}]
 assert.equal(runRequests(m,settings()).traces[0]!.code,504)
})
test('round robin, weighted and least connections choose a single branch',()=>{
 const m=chain('source','gateway','api');m.nodes.push(makeNode('api',300,150,'other'));m.edges.push(makeEdge('n1','other','e2'));m.edges[1]!.data.weight=3
 for(const strategy of ['roundRobin','weightedRoundRobin','leastConnections'] as const){m.nodes[1]!.data.config.strategy=strategy;const r=runRequests(m,settings({mode:'burst',count:8}));const one=r.spans.filter(s=>s.edgeId==='e1'&&s.phase==='request').length,two=r.spans.filter(s=>s.edgeId==='e2'&&s.phase==='request').length;assert.equal(one+two,8);assert.equal(one,strategy==='weightedRoundRobin'?6:4)}
})
test('comparison is deterministic, uses same logical endpoint and settings, no mutation',()=>{
 const a=chain('source','api','database'),b=chain('source','api','cache','database');b.edges[2]!.data.route='miss';b.workload.endpoints[0]!.id='other';b.workload.endpoints[0]!.durationFactor=99
 const cfg=settings({mode:'burst',count:20,cache:'warm'}),snapshot=JSON.stringify(b)
 const r=compareRequests(a,b,cfg);assert.ok(r.b.p95!<r.a.p95!);assert.deepEqual(compareRequests(a,b,cfg),r);assert.equal(JSON.stringify(b),snapshot);assert.deepEqual(compareRequests(a,a,cfg).a,compareRequests(a,a,cfg).b)
})
test('validated limits and tick-based unsupported patterns are explicit',()=>{
 const m=chain('source','api')
 assert.throws(()=>runRequests(m,settings({mode:'burst',count:1001})),/requestSettingsInvalid/)
 assert.throws(()=>runRequests(m,settings({endpointId:'no'})),/requestEndpointMissing/)
 assert.equal(requestEligibility(chain('source','circuitBreaker','database')),'requestBreakerUnsupported')
})
test('replica and shard routing select a single eligible target without fabricating replay',()=>{
 const m=chain('source','replicaRouter','database');m.nodes.push(makeNode('database',400,150,'replica'));m.edges[1]!.data.replicaRole='primary';const replica=makeEdge('n1','replica','e2');replica.data.replicaRole='replica';replica.data.lagMs=50;m.edges.push(replica)
 const r=runRequests(m,settings());assert.ok(r.spans.some(s=>s.edgeId==='e2'));assert.ok(!r.spans.some(s=>s.edgeId==='e1'))
 m.workload.endpoints[0]!.method='POST';assert.ok(runRequests(m,settings()).spans.some(s=>s.edgeId==='e1'))
 m.nodes[1]!.data.kind='shardRouter';m.nodes[1]!.data.config.shard={count:2};m.edges[1]!.data.shardIndex=0;m.edges[2]!.data.shardIndex=1;m.workload.endpoints[0]!.shardKey='customer'
 const b=runRequests(m,settings({mode:'burst',count:8}));assert.equal(new Set(b.spans.filter(s=>s.phase==='request'&&['e1','e2'].includes(s.edgeId??'')).map(s=>s.edgeId)).size,1)
})
test('a return-link outage occurs independently of the outbound route',()=>{
 const m=chain('source','api');m.nodes[1]!.data.config.serviceMs=1200;m.faults=[{id:'loss',targetType:'edge',targetId:'e0',kind:'outage',startSec:1,durationSec:1,value:100}]
 const r=runRequests(m,settings());assert.equal(r.traces[0]!.code,504);assert.equal(r.spans.find(s=>s.phase==='response')?.code,504);assert.equal(r.spans.find(s=>s.phase==='request')?.code,undefined)
})
test('ambiguous logical endpoint comparison and single-mode irrelevant burst inputs',()=>{
 const a=chain('source','api'),b=structuredClone(a);b.workload.endpoints[0]!.id='new';b.workload.endpoints.push({...b.workload.endpoints[0]!,id:'other'})
 assert.throws(()=>compareRequests(a,b,settings()),/requestComparisonEndpointAmbiguous/)
 assert.equal(runRequests(a,settings({count:0,spreadMs:-1})).metrics.success,1)
})
