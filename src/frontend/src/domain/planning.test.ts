import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,gatewayExample,ingest,makeNode,uid,validate} from './model.ts'
import {analyze} from './recommendations.ts'
import {simulate} from './simulation.ts'
import {calibrate,HEADER,parseMeasurements,parseReport,sweep} from './benchmarks.ts'
import {defaultCosts} from './planning-model.ts'
import {estimate,composeDraft,infrastructure} from './costs.ts'
import {workspace,deserialize,snapshot,activeScenario} from './workspace.ts'
test('recommendations compare cloned scenarios under unchanged workload and identify real model gains',()=>{
 const m=initial(),before=JSON.stringify(m),analysis=analyze(m),rec=analysis.recommendations.find(r=>r.nodeId==='db'&&r.action==='scaleCpu')
 assert.ok(rec?.candidate&&rec.comparison);assert.equal(rec.comparison.offered,analysis.baseline.offered);assert.ok(rec.comparison.completed>analysis.baseline.completed)
 assert.equal(JSON.stringify(m),before);assert.deepEqual(rec.candidate.workload,m.workload)
 assert.deepEqual(validate(rec.candidate),[]);assert.equal(rec.candidate.nodes.find(n=>n.id==='db')!.data.config.resources.memoryMb,m.resources.memoryMb)
})
test('policy rejections are informational, not automatically bypassed',()=>{
 const m=gatewayExample(),analysis=analyze(m)
 for(const action of ['reviewAuth','reviewQuota'] as const){const rec=analysis.recommendations.find(r=>r.action===action);assert.ok(rec);assert.equal(rec.candidate,undefined)}
 assert.equal(m.nodes.find(n=>n.data.kind==='apiGateway')!.data.config.authRequired,true)
})
test('replication preserves dependencies and does not change source graph',()=>{
 const m=initial();m.workload.users=4000
 const rec=analyze(m).recommendations.find(r=>r.action==='replica'&&r.candidate)
 assert.ok(rec?.candidate);assert.equal(rec.candidate.nodes.length,m.nodes.length+1);assert.equal(rec.candidate.edges.length,m.edges.length+2);assert.deepEqual(validate(rec.candidate),[])
 assert.equal(m.nodes.length,5)
})
test('read caching restricted to exclusively GET workload',()=>{
 const m=initial();assert.equal(analyze(m).recommendations.some(r=>r.action==='cacheReads'),false)
 m.workload.endpoints=m.workload.endpoints.filter(e=>e.method==='GET');m.workload.users=1000
 const rec=analyze(m).recommendations.find(r=>r.action==='cacheReads')
 assert.ok(rec?.candidate);assert.deepEqual(validate(rec.candidate),[]);assert.equal(rec.candidate.nodes.find(n=>n.data.kind==='cache')?.data.config.hitRate,50)
 assert.ok(simulate(rec.candidate).completed>=simulate(m).completed)
})
test('numeric CSV import, calibrated formulas and provenance survive workspace snapshots',()=>{
 const [sample]=parseMeasurements(HEADER+'\nisolated-api,500,50,4,20,256,261')
 const m=initial(),next=calibrate(m,'api1',sample!),c=next.nodes.find(n=>n.id==='api1')!.data.config
 assert.equal(c.cpuMs,4);assert.equal(c.serviceMs,20);assert.equal(c.baseMb,256);assert.equal(c.requestMb,.5)
 assert.equal(c.resources.cores,m.resources.cores);assert.equal(c.calibration?.sample.label,'isolated-api')
 const w=workspace(next);snapshot(activeScenario(w),'benchmarked',next)
 assert.equal(deserialize(w).projects[0]!.scenarios[0]!.versions[0]!.model.nodes.find(n=>n.id==='api1')!.data.config.calibration?.sample.rps,500)
})
test('CSV rejects invalid numeric fields and unsafe limits; calibration does not modify source',()=>{
 const m=initial(),before=JSON.stringify(m)
 for(const csv of [HEADER+'\na,0,50,4,20,256,261',HEADER+'\na,500,101,4,20,256,261',HEADER+'\na,500,50,4,20,256,200',HEADER+'\na,Infinity,50,4,20,256,261','wrong,headers\na,1'])assert.throws(()=>parseMeasurements(csv))
 const [sample]=parseMeasurements(HEADER+'\na,500,50,4,20,256,261')
 assert.throws(()=>calibrate(m,'traffic',sample!));assert.equal(JSON.stringify(m),before)
})
test('sweep starts independently at each level with monotonic offered load',()=>{
 const m=initial(),points=sweep(m,3)
 assert.deepEqual(points.map(p=>p.factor),[.5,1,2,4,8]);assert.deepEqual(points.map(p=>p.result.offered),[300,600,1200,2400,4800]);assert.equal(m.workload.users,300)
 assert.ok(points[4]!.result.failed>0);assert.equal(points[0]!.result.seconds,3)
})
test('report validates measured counts and percentiles, does not invent missing samples',()=>{
 const valid={version:'archforge-load-report-v1',durationSeconds:3,requestedRps:10,requests:30,success:20,meanMs:15,p95Ms:30,statuses:{200:20,503:9,error:1}}
 assert.equal(parseReport(valid).p95Ms,30);assert.throws(()=>parseReport({...valid,success:21}));assert.throws(()=>parseReport({...valid,statuses:{200:20,'__proto__':10}}));assert.throws(()=>parseReport({...valid,p95Ms:NaN}))
 const empty={...valid,requests:0,success:0,meanMs:null,p95Ms:null,statuses:{}};assert.equal(parseReport(empty).p95Ms,null)
})
test('cost assumptions include provisioned disabled nodes and exclude clients; budget and export safe',()=>{
 const m=initial();m.costs={...defaultCosts(),hours:100,cpuHour:1,ramHour:.5,fixedMonthly:10,egressGb:100,egressRate:.1,budget:100}
 m.nodes[1]!.data.config.enabled=false;m.nodes[1]!.data.label='\n malicious: ${SECRET}'
 const e=estimate(m);assert.equal(e.nodes.length,4);assert.equal(e.nodes[0]!.total,810);assert.equal(e.total,3250);assert.equal(e.overBudget,true)
 const compose=JSON.parse(composeDraft(m));assert.equal(Object.keys(compose.services).length,4);assert.ok(!composeDraft(m).includes('SECRET'));assert.ok(Object.values(compose.services).every((s:any)=>s.image.startsWith('replace-me.invalid/')&&s.profiles[0]==='review-only'&&!s.ports&&!s.environment))
 const plan=JSON.parse(infrastructure(m));assert.equal(plan.draft,true);assert.equal(plan.connections.length,m.edges.length)
})
test('templates validate and survive import as detached safe config',()=>{
 const m=initial(),n=makeNode('api',50,50);m.templates=[{id:uid(),name:'My API',kind:'api',technology:'Spring Boot',config:n.data.config}]
 const clean=ingest(m);clean.templates![0]!.config.cpuMs=99;assert.notEqual(m.templates[0]!.config.cpuMs,99)
 assert.throws(()=>ingest({...m,templates:[{...m.templates![0],kind:'source'}]}))
 assert.throws(()=>ingest({...m,costs:{...defaultCosts(),cpuHour:-1}}))
 const value=deserialize(workspace(m));assert.equal(activeScenario(value).model.templates?.[0]?.technology,'Spring Boot')
})
