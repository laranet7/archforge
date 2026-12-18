import {test} from 'node:test'
import assert from 'node:assert/strict'
import {templateModel} from './examples.ts'
import {runRequests,compareRequests,defaultRequestSettings,type RequestSettings} from './request-simulation.ts'
import {defaultJourneys,plannedRequests,validateJourneys,newJourneyStep,type JourneyProfile} from './journey-model.ts'
import {ingest,type Model} from './model.ts'
const shop=()=>templateModel('ecommerceMicroservices')
const cfg=(journeys:JourneyProfile[],extra:Partial<RequestSettings>={}):RequestSettings=>({...defaultRequestSettings(),mode:'journey',journeys,...extra})
const buyer=(m:Model,users=1)=>{const p=defaultJourneys(m.workload.endpoints).at(-1)!;p.users=users;return p}
test('13a e-commerce template includes exact routes to four independent services and all endpoints',()=>{
 const m=shop();assert.equal(m.nodes.length,10);assert.equal(m.workload.endpoints.length,5);assert.equal(ingest(m).exampleId,'ecommerceMicroservices')
 const p=buyer(m);const r=runRequests(m,cfg([p]));assert.equal(r.traces.length,5);assert.equal(r.metrics.journey?.success,1)
 assert.deepEqual(r.traces.map(r=>r.endpoint),['POST /api/auth/login','GET /api/products','GET /api/products/15','POST /api/cart','POST /api/orders'])
 const targets=['gw-auth','gw-catalog','gw-catalog-detail','gw-cart','gw-orders']
 for(let i=0;i<targets.length;i++)assert.ok(r.traces[i]!.spans.some(s=>s.edgeId===targets[i]&&s.phase==='request'))
})
test('13b login response creates session; each protected step starts only after previous response and think time',()=>{
 const m=shop(),p=buyer(m),r=runRequests(m,cfg([p]))
 assert.equal(r.traces[0]!.authenticatedBefore,false);assert.equal(r.traces[0]!.authenticatedAfter,true)
 for(let i=1;i<r.traces.length;i++){assert.equal(r.traces[i]!.authenticatedBefore,true);assert.equal(r.traces[i]!.start,r.traces[i-1]!.end+p.steps[i]!.waitMs)}
 assert.equal(r.sessions?.[0]?.end,r.traces.at(-1)?.end);assert.equal(r.sessions?.[0]?.authenticated,true)
})
test('13b login with invalid credentials returns 401 and stop skips later requests',()=>{
 const m=shop();m.workload.endpoints.find(e=>e.id==='login')!.credentialsPct=0
 const r=runRequests(m,cfg([buyer(m,2)]))
 assert.equal(r.traces.length,2);assert.ok(r.traces.every(t=>t.code===401&&t.authenticatedAfter===false))
 assert.equal(r.metrics.journey?.failed,2);assert.equal(r.metrics.journey?.skipped,8);assert.equal(r.metrics.journey?.stopped,2)
})
test('13c continue after failed login leads to protected 401; session is isolated per user',()=>{
 const m=shop(),p=buyer(m);m.workload.endpoints.find(e=>e.id==='login')!.credentialsPct=0;p.steps[0]!.onError='continue'
 const r=runRequests(m,cfg([p]));assert.deepEqual(r.traces.map(t=>t.code),[401,401]);assert.equal(r.metrics.journey?.skipped,3)
 const other=shop(),login=buyer(other),anonymous={name:'No login',users:1,steps:[{...newJourneyStep('catalog'),auth:'required' as const}]}
 const s=runRequests(other,cfg([login,anonymous]));assert.equal(s.sessions?.[0]?.success,true);assert.equal(s.sessions?.[1]?.success,false);assert.equal(s.traces.at(-1)?.code,401)
})
test('13b public login is not blocked by global gateway auth; individual mode still enforces its original policy',()=>{
 const m=shop();m.nodes.find(n=>n.id==='gw')!.data.config.authRequired=true
 m.workload.endpoints.find(e=>e.id==='catalog')!.credentialsPct=0
 assert.equal(runRequests(m,cfg([buyer(m)])).metrics.journey?.success,1)
 assert.equal(runRequests(m,{...defaultRequestSettings(),endpointId:'catalog'}).traces[0]?.code,401)
})
test('13c repetitions preserve same session and run sequentially; failed operation does not manufacture successful completion',()=>{
 const m=shop(),p=buyer(m);p.steps[1]!.repeats=3
 const r=runRequests(m,cfg([p]));assert.equal(r.traces.length,7);assert.deepEqual(r.traces.filter(t=>t.step===2).map(t=>t.repetition),[1,2,3])
 m.nodes.find(n=>n.id==='orders')!.data.config.enabled=false
 const failed=runRequests(m,cfg([p]));assert.equal(failed.traces.at(-1)?.code,503);assert.equal(failed.sessions?.[0]?.success,false)
})
test('13d mixed 100 users share engine capacities and respect profile mix',()=>{
 const m=shop(),p=defaultJourneys(m.workload.endpoints),r=runRequests(m,cfg(p))
 assert.equal(r.sessions?.length,100);assert.equal(r.traces.length,350);assert.equal(r.metrics.journey?.success,100)
 assert.deepEqual(r.metrics.journey?.profiles.map(p=>p.users),[60,30,10]);assert.equal(r.traces.filter(t=>t.endpoint==='POST /api/orders').length,10);assert.ok(r.spans.some(s=>s.phase==='wait'))
 const single=runRequests(m,cfg([buyer(m)]));assert.ok(r.metrics.p95!>single.metrics.p95!)
})
test('13d 1,000 mixed users stay within bounded experiment and do not mutate architecture',()=>{
 const m=shop(),p=defaultJourneys(m.workload.endpoints);for(const profile of p)profile.users*=10
 const before=JSON.stringify(m),r=runRequests(m,cfg(p));assert.equal(r.sessions?.length,1000);assert.equal(r.metrics.journey?.planned,3500);assert.equal(r.metrics.journey?.success,1000);assert.equal(r.traces.length,3500);assert.equal(before,JSON.stringify(m))
})
test('13e comparison remaps method/path across scenarios, preserves seed and reports session outcomes',()=>{
 const a=shop(),b=shop(),p=defaultJourneys(a.workload.endpoints);for(const e of b.workload.endpoints)e.id='b-'+e.id
 const before=JSON.stringify(b),same=compareRequests(a,b,cfg(p));assert.deepEqual(same.a,same.b);assert.equal(JSON.stringify(b),before)
 b.nodes.find(n=>n.id==='orders')!.data.config.enabled=false
 const different=compareRequests(a,b,cfg(p));assert.equal(different.a.journey?.success,100);assert.equal(different.b.journey?.success,90)
 b.workload.endpoints=b.workload.endpoints.filter(e=>e.id!=='b-orders');assert.throws(()=>compareRequests(a,b,cfg(p)),/requestComparisonEndpoint/)
})
test('13e failed requests keep deterministic planned IDs and explicit skips',()=>{
 const m=shop(),p=defaultJourneys(m.workload.endpoints),a=runRequests(m,cfg(p));m.nodes.find(n=>n.id==='cart')!.data.config.enabled=false;const b=runRequests(m,cfg(p))
 const aId=a.traces.find(t=>t.sessionId===91&&t.endpoint==='POST /api/auth/login')?.id
 const bId=b.traces.find(t=>t.sessionId===91&&t.endpoint==='POST /api/auth/login')?.id
 assert.equal(aId,bId);assert.equal(b.metrics.journey?.skipped,10)
})
test('13 limits validate endpoints, counts, waits, repetitions and experiment duration',()=>{
 const m=shop(),p=buyer(m)
 assert.equal(validateJourneys(m,[{...p,users:1001}]),'journeyInvalid');assert.equal(validateJourneys(m,[p,p]),'journeyInvalid')
 assert.equal(validateJourneys(m,[{...p,steps:[{...newJourneyStep('missing')}]}]),'journeyEndpointMissing')
 const repeated={...p,users:1000,steps:[{...p.steps[0]!,repeats:10}]};assert.equal(validateJourneys(m,[repeated]),'journeyLimit')
 const long={...p,steps:[{...p.steps[0]!,repeats:10,waitMs:60000}]};assert.throws(()=>runRequests(m,cfg([long])),/journeyDurationLimit/)
 assert.equal(plannedRequests([p]),5)
})
