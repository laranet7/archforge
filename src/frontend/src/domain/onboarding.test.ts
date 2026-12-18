import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blankModel,makeNode,makeEdge,ingest,validate,initial,removeGraphElements} from './model.ts'
import {emptyWorkspace,project,select,deserialize,activeScenario} from './workspace.ts'
import {simulate} from './simulation.ts'
test('blank designs persist with zero nodes/endpoints but are not runnable',()=>{
 const draft=blankModel('New system'),w=emptyWorkspace(),p=project('New system',draft)
 w.projects.push(p);select(w,p.id,p.scenarios[0]!.id)
 const loaded=activeScenario(deserialize(w)).model
 assert.equal(loaded.nodes.length,0);assert.equal(loaded.workload.endpoints.length,0)
 assert.equal(validate(loaded,true).length,0);assert.ok(simulate(loaded).issues.length)
})
test('build order is flexible but draft validation still rejects duplicate origins and cycles',()=>{
 const m=blankModel('System');m.nodes.push(makeNode('api',300,0,'api'))
 assert.equal(validate(m,true).length,0)
 m.nodes.push(makeNode('source',0,0,'src'))
 m.edges.push(makeEdge('src','api','link'))
 assert.equal(validate(m,true).length,0);assert.ok(simulate(m).issues.length)
 m.workload.endpoints.push(initial().workload.endpoints[0]!)
 assert.equal(simulate(ingest(m)).completed,100)
 m.nodes.push(makeNode('source',0,200,'duplicate'))
 assert.throws(()=>ingest(m))
 m.nodes.pop();m.nodes.push(makeNode('database',600,0,'db'));m.edges.push(makeEdge('api','db','forward'),makeEdge('db','api','cycle'))
 assert.throws(()=>ingest(m),/cycle/)
})

import {examples,templateModel} from './examples.ts'
import {reviewArchitecture} from './architecture-review.ts'
test('all educational templates are runnable and retain their information identity in saved models',()=>{
 assert.equal(examples.length,7)
 for(const e of examples){const m=ingest(templateModel(e.id));assert.equal(m.exampleId,e.id);assert.equal(validate(m).length,0)}
 assert.throws(()=>ingest({...initial(),exampleId:'unsupported'}))
})
test('single-target balancer is an advisory, not an invalid architecture; example still simulates',()=>{
 const m=templateModel('gatewayChain')
 assert.ok(reviewArchitecture(m).some(f=>f.nodeId==='lb'&&f.code==='ruleBalancerSingle'))
 assert.equal(simulate(m).completed,360)
 const second=makeNode('apiGateway',550,420,'gw2');m.nodes.push(second);m.edges.push(makeEdge('lb','gw2'))
 assert.ok(!reviewArchitecture(m).some(f=>f.nodeId==='lb'&&f.code==='ruleBalancerSingle'))
 assert.ok(reviewArchitecture(m).some(f=>f.nodeId==='gw2'&&f.code==='ruleGatewayMissing'))
})
test('batch graph deletion removes incident edges and their faults while preserving unrelated graph and settings',()=>{
 const m=initial(),removed=m.nodes[1]!.id,incident=m.edges.find(e=>e.source===removed||e.target===removed)!,other=m.edges.find(e=>e.source!==removed&&e.target!==removed)!
 m.faults=[{id:'f-node',targetType:'node',targetId:removed,kind:'outage',startSec:1,durationSec:2,value:0},{id:'f-incident',targetType:'edge',targetId:incident.id,kind:'loss',startSec:1,durationSec:2,value:10},{id:'f-other',targetType:'edge',targetId:other.id,kind:'loss',startSec:1,durationSec:2,value:10}]
 const partial=removeGraphElements(m,[removed],[])
 assert.ok(!partial.nodes.some(n=>n.id===removed))
 assert.ok(!partial.edges.some(e=>e.source===removed||e.target===removed))
 assert.deepEqual(partial.faults?.map(f=>f.id),['f-other']);assert.equal(validate(partial,true).length,0)
 const all=removeGraphElements(m,m.nodes.map(n=>n.id),m.edges.map(e=>e.id))
 assert.equal(all.nodes.length,0);assert.equal(all.edges.length,0);assert.equal(all.faults?.length,0);assert.deepEqual(all.workload,m.workload);assert.equal(validate(all,true).length,0);assert.ok(m.nodes.length>0)
})
