import {ingest,type Model} from './model.ts'
import {validMeasurement,cleanMeasurement,type Measurement} from './planning-model.ts'
import {evaluate,type Comparison} from './workspace.ts'
export const HEADER='label,rps,cpu_pct,cores,mean_ms,base_mb,memory_mb'
export function parseMeasurements(csv:string):Measurement[]{
 if(new TextEncoder().encode(csv).length>120_000)throw Error('invalidMeasurement')
 const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/)
 if(lines.shift()?.trim()!==HEADER||!lines.length||lines.length>200)throw Error('invalidMeasurement')
 const num=(s:string)=>/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.trim())?Number(s):NaN
 return lines.map(line=>{
  const fields=line.split(',');if(fields.length!==7)throw Error('invalidMeasurement')
  const [label,rps,cpuPct,cores,meanMs,baseMb,memoryMb]=fields
  const row={label:label!.trim(),rps:num(rps!),cpuPct:num(cpuPct!),cores:num(cores!),meanMs:num(meanMs!),baseMb:num(baseMb!),memoryMb:num(memoryMb!)}
  if(!validMeasurement(row))throw Error('invalidMeasurement')
  return cleanMeasurement(row)
 })
}
export function calibrate(model:Model,nodeId:string,sample:Measurement):Model{
 if(!validMeasurement(sample))throw Error('invalidMeasurement')
 const next=ingest(model),node=next.nodes.find(n=>n.id===nodeId)
 if(!node||['source','sink'].includes(node.data.kind))throw Error('invalidMeasurement')
 const cpuMs=sample.cores*sample.cpuPct*10/sample.rps
 const requestMb=(sample.memoryMb-sample.baseMb)/(sample.rps*sample.meanMs/1000)
 if(cpuMs>60000||requestMb>1048576)throw Error('invalidMeasurement')
 node.data.config={...node.data.config,cpuMs,serviceMs:sample.meanMs,baseMb:sample.baseMb,requestMb,calibration:{sample:cleanMeasurement(sample),appliedAt:new Date().toISOString()}}
 return ingest(next)
}
export interface SweepPoint {factor:number;users:number;result:Comparison}
export function sweep(model:Model,seconds:number):SweepPoint[]{
 const base=ingest(model)
 return [.5,1,2,4,8].map(factor=>{const m=ingest(base);m.workload.users=Math.min(10_000_000,base.workload.users*factor);return {factor,users:m.workload.users,result:evaluate(m,Math.min(30,Math.max(1,seconds)))}})
}
export interface ObservedReport {version:'archforge-load-report-v1';durationSeconds:number;requestedRps:number;requests:number;success:number;meanMs:number|null;p95Ms:number|null;statuses:Record<string,number>}
export function parseReport(raw:unknown):ObservedReport{
 const r=raw as ObservedReport
 const count=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=3000
 const real=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max
 if(!r||r.version!=='archforge-load-report-v1'||!real(r.durationSeconds,.001,180)||!real(r.requestedRps,1,100)||!count(r.requests)||!count(r.success)||r.success>r.requests||!r.statuses||typeof r.statuses!=='object'||Array.isArray(r.statuses))throw Error('invalidReport')
 if(r.success===0?(r.meanMs!==null||r.p95Ms!==null):(!real(r.meanMs,0,180000)||!real(r.p95Ms,0,180000)))throw Error('invalidReport')
 const statuses:Record<string,number>={};let requests=0,success=0
 for(const [status,value] of Object.entries(r.statuses)){if(!/^[1-5][0-9]{2}$/.test(status)&&status!=='error'||!count(value))throw Error('invalidReport');statuses[status]=value;requests+=value;if(status.startsWith('2'))success+=value}
 if(requests!==r.requests||success!==r.success)throw Error('invalidReport')
 return {version:r.version,durationSeconds:r.durationSeconds,requestedRps:r.requestedRps,requests:r.requests,success:r.success,meanMs:r.meanMs,p95Ms:r.p95Ms,statuses}
}
