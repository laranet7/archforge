// Design parameters; no runtime state or credentials are persisted.
export type FaultKind='outage'|'capacity'|'latency'|'loss'
export interface FaultEvent {id:string;targetType:'node'|'edge';targetId:string;kind:FaultKind;startSec:number;durationSec:number;value:number}
export type BreakerPhase='closed'|'open'|'halfOpen'
export interface BreakerConfig {thresholdPct:number;badTicks:number;cooldownSec:number;probeRps:number}
export interface ReplicaConfig {readFallback:boolean;maxLagMs:number;replayFactor:number}
export interface ShardConfig {count:number}
export const defaultBreaker=():BreakerConfig=>({thresholdPct:50,badTicks:2,cooldownSec:5,probeRps:10})
export const defaultReplica=():ReplicaConfig=>({readFallback:true,maxLagMs:1000,replayFactor:1})
export const defaultShard=():ShardConfig=>({count:2})
const finite=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max
const integer=(x:unknown,min:number,max:number)=>finite(x,min,max)&&Number.isInteger(x)
export function validBreaker(x:unknown):x is BreakerConfig {const c=x as BreakerConfig;return !!c&&finite(c.thresholdPct,1,100)&&integer(c.badTicks,1,20)&&integer(c.cooldownSec,1,120)&&finite(c.probeRps,.01,1e6)}
export function validReplica(x:unknown):x is ReplicaConfig {const c=x as ReplicaConfig;return !!c&&typeof c.readFallback==='boolean'&&finite(c.maxLagMs,0,600000)&&finite(c.replayFactor,0,10)}
export function validShard(x:unknown):x is ShardConfig {return !!x&&integer((x as ShardConfig).count,1,32)}
export function cleanBreaker(c:BreakerConfig):BreakerConfig{return {thresholdPct:c.thresholdPct,badTicks:c.badTicks,cooldownSec:c.cooldownSec,probeRps:c.probeRps}}
export function cleanReplica(c:ReplicaConfig):ReplicaConfig{return {readFallback:c.readFallback,maxLagMs:c.maxLagMs,replayFactor:c.replayFactor}}
export function cleanShard(c:ShardConfig):ShardConfig{return {count:c.count}}
const safeId=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!(v in Object.prototype)
export function validFault(x:unknown):x is FaultEvent{
 const f=x as FaultEvent
 return !!f&&safeId(f.id)&&safeId(f.targetId)&&['node','edge'].includes(f.targetType)&&['outage','capacity','latency','loss'].includes(f.kind)&&
  !(f.kind==='capacity'&&f.targetType!=='node')&&!(f.kind==='loss'&&f.targetType!=='edge')&&integer(f.startSec,0,119)&&integer(f.durationSec,1,120)&&finite(f.value,0,f.kind==='latency'?600000:100)
}
export function cleanFault(f:FaultEvent):FaultEvent{return {id:f.id,targetType:f.targetType,targetId:f.targetId,kind:f.kind,startSec:f.startSec,durationSec:f.durationSec,value:f.value}}
export interface FaultEffect {outage:boolean;capacityFactor:number;lossFactor:number;latencyMs:number;ids:string[]}
const normal=():FaultEffect=>({outage:false,capacityFactor:1,lossFactor:1,latencyMs:0,ids:[]})
export function faultEffects(faults:FaultEvent[],clock:number){
 const nodes=new Map<string,FaultEffect>(),edges=new Map<string,FaultEffect>(),active:FaultEvent[]=[]
 for(const f of faults){
  if(clock<f.startSec||clock>=f.startSec+f.durationSec)continue
  active.push(f);const map=f.targetType==='node'?nodes:edges
  const effect=map.get(f.targetId)??normal();effect.ids.push(f.id)
  if(f.kind==='outage')effect.outage=true
  else if(f.kind==='capacity')effect.capacityFactor=Math.min(effect.capacityFactor,f.value/100)
  else if(f.kind==='loss')effect.lossFactor*=1-f.value/100
  else effect.latencyMs=Math.min(600000,effect.latencyMs+f.value)
  map.set(f.targetId,effect)
 }
 return {nodes,edges,active}
}
export const readMethod=(method:string)=>['GET','HEAD'].includes(method.toUpperCase())
export function hashShard(key:string,count:number):number{let hash=2166136261;for(const c of key){hash=Math.imul(hash^c.charCodeAt(0),16777619)}return (hash>>>0)%count}
