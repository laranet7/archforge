import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,ingest} from './model.ts'
import {workspace,activeProject,activeScenario,scenario,select,snapshot,restoreVersion,deserialize,compare,readWorkspace,project,workspaceContentSignature,preferredScenario} from './workspace.ts'
test('scenario isolation and immutable restoration',()=>{const w=workspace();const s=activeScenario(w);const other=scenario('Peak',s.model);activeProject(w).scenarios.push(other);const v=snapshot(s,'v1',s.model);s.model.workload.users=900;assert.equal(v.model.workload.users,300);select(w,w.activeProjectId,other.id);assert.equal(activeScenario(w).model.workload.users,300);const copy=restoreVersion(s,v.id);copy.nodes[0]!.data.label='new';assert.notEqual(v.model.nodes[0]!.data.label,'new')})
test('workspace sanitizes imported fields and validates selection',()=>{const w=workspace();const safe=deserialize({...w,unexpected:true});assert.equal('unexpected' in safe,false);assert.throws(()=>deserialize({...w,activeScenarioId:'bad'}));const duplicates=structuredClone(w);duplicates.projects.push(structuredClone(w.projects[0]!));assert.throws(()=>deserialize(duplicates))})
test('legacy migration preserves saved graph and new project independent',()=>{const legacy=initial();legacy.title='My old design';legacy.workload.users=100;const w=readWorkspace({getItem:k=>k==='archforge.flow.v1'?JSON.stringify(legacy):null}).value;assert.equal(activeScenario(w).model.workload.users,100);assert.equal(activeProject(w).name,'My old design');const p=project('Other',legacy);p.scenarios[0]!.model.workload.users=999;assert.equal(activeScenario(w).model.workload.users,100)})
test('same-workload comparison is repeatable and isolated',()=>{const a=initial(),b=ingest(a);b.workload.users=1000;b.resources.cores=8;const c=compare(a,b,5,true);assert.equal(c.a.offered,c.b.offered);assert.ok(c.b.completed>=c.a.completed);assert.deepEqual(c,compare(a,b,5,true));assert.equal(b.workload.users,1000);assert.notEqual(compare(a,b,5,false).a.offered,compare(a,b,5,false).b.offered)})
test('invalid current workspace is not silently treated as valid',()=>{const r=readWorkspace({getItem:k=>k==='archforge.workspace.v2'?'{}':null});assert.equal(r.recovery,true)})

test('a new user has an empty workspace and never receives an example implicitly',()=>{
 const w=readWorkspace({getItem:()=>null}).value
 assert.deepEqual(w,{version:2,activeProjectId:'',activeScenarioId:'',projects:[]})
 assert.deepEqual(deserialize(w),w)
 assert.throws(()=>deserialize({...w,activeProjectId:'missing'}))
})

test('selection changes alone do not dirty the saved workspace',()=>{
 const w=workspace(),before=workspaceContentSignature(w),p=activeProject(w),alternative=scenario('Peak',p.scenarios[0]!.model)
 p.scenarios.push(alternative);assert.notEqual(workspaceContentSignature(w),before)
 const saved=workspaceContentSignature(w);select(w,p.id,alternative.id)
 assert.equal(workspaceContentSignature(w),saved)
 activeScenario(w).model.workload.users=777;assert.notEqual(workspaceContentSignature(w),saved)
})
test('quick project switch resumes the remembered valid scenario or falls back',()=>{
 const w=workspace(),p=activeProject(w),other=project('Analytics',initial()),peak=scenario('Peak',initial())
 other.scenarios.push(peak);w.projects.push(other)
 assert.equal(preferredScenario(w,p.id,'missing'),w.activeScenarioId)
 assert.equal(preferredScenario(w,other.id,peak.id),peak.id)
 assert.equal(preferredScenario(w,other.id,'deleted'),other.scenarios[0]!.id)
 assert.throws(()=>preferredScenario(w,'missing'))
})
