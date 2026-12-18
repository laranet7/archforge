import { type Model, ingest, initial, uid } from './model.ts'
import { simulate, freshState, counters, type StatusCounts } from './simulation.ts'
export interface Version {id:string;name:string;createdAt:string;model:Model}
export interface Scenario {id:string;name:string;model:Model;versions:Version[]}
export interface Project {id:string;name:string;scenarios:Scenario[]}
export interface Workspace {version:2;activeProjectId:string;activeScenarioId:string;projects:Project[]}
export const MAX_BYTES=1_800_000,MAX_PROJECTS=12,MAX_SCENARIOS=12,MAX_VERSIONS=20
const label=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=120
const date=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v))
const fail=():never=>{throw Error('invalidWorkspace')}
export function scenario(name:string,model:Model):Scenario{if(!label(name))fail();return {id:uid(),name:name.trim(),model:ingest(model),versions:[]}}
export function project(name:string,model:Model,scenarioName='Baseline'):Project{if(!label(name))fail();return {id:uid(),name:name.trim(),scenarios:[scenario(scenarioName,model)]}}
export function workspace(model:Model=initial(),projectName=model.title,scenarioName='Baseline'):Workspace{
 const p=project(projectName,model,scenarioName);return {version:2,activeProjectId:p.id,activeScenarioId:p.scenarios[0]!.id,projects:[p]}
}
export const emptyWorkspace=():Workspace=>({version:2,activeProjectId:'',activeScenarioId:'',projects:[]})
export function activeProject(w:Workspace):Project{return w.projects.find(p=>p.id===w.activeProjectId)!}
export function activeScenario(w:Workspace):Scenario{return activeProject(w).scenarios.find(s=>s.id===w.activeScenarioId)!}
export function select(w:Workspace,p:string,s:string):void{const target=w.projects.find(item=>item.id===p);if(!target?.scenarios.some(item=>item.id===s))fail();w.activeProjectId=p;w.activeScenarioId=s}
// Selection is navigation, not a design mutation. Save snapshots track content separately.
export function workspaceContentSignature(w:Workspace):string{return JSON.stringify(w.projects)}
export function preferredScenario(w:Workspace,projectId:string,remembered?:string):string{
 const p=w.projects.find(item=>item.id===projectId);if(!p)throw Error('invalidWorkspace')
 if(projectId===w.activeProjectId&&p.scenarios.some(s=>s.id===w.activeScenarioId))return w.activeScenarioId
 if(remembered&&p.scenarios.some(s=>s.id===remembered))return remembered
 return p.scenarios[0]!.id
}
export function snapshot(s:Scenario,name:string,model:Model):Version{if(!label(name)||s.versions.length>=MAX_VERSIONS)throw Error('workspaceLimit');const v={id:uid(),name:name.trim(),createdAt:new Date().toISOString(),model:ingest(model)};s.versions.unshift(v);return v}
export function restoreVersion(s:Scenario,v:string):Model{const found=s.versions.find(x=>x.id===v);if(!found)fail();return ingest(found!.model)}
export function deserialize(raw:unknown):Workspace{
 if(raw&&typeof raw==='object'&&'version' in raw&&raw.version===1)return workspace(ingest(raw))
 const w=raw as Workspace
 if(!w||w.version!==2||!Array.isArray(w.projects)||w.projects.length>MAX_PROJECTS)fail()
 if(!w.projects.length){if(w.activeProjectId!==''||w.activeScenarioId!=='')fail();return emptyWorkspace()}
 if(!label(w.activeProjectId)||!label(w.activeScenarioId))fail()
 const ids=new Set<string>()
 const checkId=(id:unknown)=>{if(!label(id)||ids.has(id))throw Error('invalidWorkspace');ids.add(id)}
 const projects=w.projects.map(p=>{
  if(!p||!label(p.name)||!Array.isArray(p.scenarios)||!p.scenarios.length||p.scenarios.length>MAX_SCENARIOS)fail()
  checkId(p.id)
  return {id:p.id,name:p.name.trim(),scenarios:p.scenarios.map(s=>{
   if(!s||!label(s.name)||!Array.isArray(s.versions)||s.versions.length>MAX_VERSIONS)fail();checkId(s.id)
   return {id:s.id,name:s.name.trim(),model:ingest(s.model),versions:s.versions.map(v=>{if(!v||!label(v.name)||!date(v.createdAt))fail();checkId(v.id);return {id:v.id,name:v.name.trim(),createdAt:v.createdAt,model:ingest(v.model)}})}
  })}
 })
 const result:Workspace={version:2,activeProjectId:w.activeProjectId,activeScenarioId:w.activeScenarioId,projects};select(result,w.activeProjectId,w.activeScenarioId)
 if(new TextEncoder().encode(JSON.stringify(result)).length>MAX_BYTES)throw Error('workspaceLimit')
 return result
}
export function readWorkspace(storage:Pick<Storage,'getItem'>):{value:Workspace;recovery:boolean}{
 const current=storage.getItem('archforge.workspace.v2')
 if(current){try{return {value:deserialize(JSON.parse(current)),recovery:false}}catch{return {value:emptyWorkspace(),recovery:true}}}
 const legacy=storage.getItem('archforge.flow.v1')
 if(legacy){try{return {value:workspace(ingest(JSON.parse(legacy))),recovery:false}}catch{return {value:emptyWorkspace(),recovery:true}}}
 return {value:emptyWorkspace(),recovery:false}
}
export interface Candidate {id:string;label:string;model:Model}
export function candidates(w:Workspace):Candidate[]{
 return w.projects.flatMap(p=>p.scenarios.flatMap(s=>[{id:s.id,label:p.name+' / '+s.name,model:s.model},...s.versions.map(v=>({id:v.id,label:p.name+' / '+s.name+' / '+v.name,model:v.model}))]))
}
export interface Comparison {offered:number;completed:number;failed:number;latency:number;peakQueue:number;status:StatusCounts;series:number[];failedSeries:number[];active:number;seconds:number}
export function evaluate(model:Model,ticks:number):Comparison{
 const seconds=Math.min(60,Math.max(1,Math.floor(ticks||1)));let state=freshState(),offered=0,completed=0,failed=0,latencySum=0,peakQueue=0,active=0;const status=counters(),series:number[]=[],failedSeries:number[]=[]
 for(let i=0;i<seconds;i++){
  const r=simulate(model,state);if(r.issues.length)throw Error(r.issues[0]);state=r.state;offered+=r.offered;completed+=r.completed;failed+=r.failed;latencySum+=r.latencyMs*r.completed;peakQueue=Math.max(peakQueue,r.backlog);active=Math.max(active,Object.values(r.edgeActive).reduce((a,b)=>a+b,0));series.push(r.completed);failedSeries.push(r.failed)
  for(const code of [200,401,404,429,503] as const)status[code]+=r.status[code]
 }
 return {offered:offered/seconds,completed:completed/seconds,failed:failed/seconds,latency:completed?latencySum/completed:0,peakQueue,status,series,failedSeries,active,seconds}
}
export function compare(a:Model,b:Model,ticks:number,sameWorkload:boolean):{a:Comparison;b:Comparison}{
 const left=ingest(a),right=ingest(b)
 if(sameWorkload)right.workload=structuredClone(left.workload)
 return {a:evaluate(left,ticks),b:evaluate(right,ticks)}
}
