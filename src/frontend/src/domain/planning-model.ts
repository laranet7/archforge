import type {Config,Kind} from './model.ts'
export interface Measurement {label:string;rps:number;cpuPct:number;cores:number;meanMs:number;baseMb:number;memoryMb:number}
export interface Calibration {sample:Measurement;appliedAt:string}
export interface Template {id:string;name:string;kind:Kind;technology:string;config:Config}
export interface CostSettings {hours:number;cpuHour:number;ramHour:number;fixedMonthly:number;egressGb:number;egressRate:number;budget:number}
export const defaultCosts=():CostSettings=>({hours:730,cpuHour:.04,ramHour:.005,fixedMonthly:0,egressGb:0,egressRate:.09,budget:0})
const finite=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
export function validMeasurement(v:unknown):v is Measurement{
 const m=v as Measurement
 return !!m&&typeof m.label==='string'&&m.label.trim().length>0&&m.label.length<=120&&finite(m.rps,.01,1e9)&&finite(m.cpuPct,.01,100)&&finite(m.cores,1,256)&&finite(m.meanMs,.01,600000)&&finite(m.baseMb,0,1048576)&&finite(m.memoryMb,m.baseMb,1048576)
}
export function cleanMeasurement(m:Measurement):Measurement{return {label:m.label,rps:m.rps,cpuPct:m.cpuPct,cores:m.cores,meanMs:m.meanMs,baseMb:m.baseMb,memoryMb:m.memoryMb}}
export function validCalibration(v:unknown):v is Calibration{
 const c=v as Calibration;return !!c&&validMeasurement(c.sample)&&typeof c.appliedAt==='string'&&c.appliedAt.length<=40&&Number.isFinite(Date.parse(c.appliedAt))
}
export function cleanCalibration(c:Calibration):Calibration{return {sample:cleanMeasurement(c.sample),appliedAt:c.appliedAt}}
export function validCosts(v:unknown):v is CostSettings{
 const c=v as CostSettings;return !!c&&finite(c.hours,0,744)&&finite(c.cpuHour,0,10000)&&finite(c.ramHour,0,10000)&&finite(c.fixedMonthly,0,1e7)&&finite(c.egressGb,0,1e9)&&finite(c.egressRate,0,10000)&&finite(c.budget,0,1e12)
}
export function cleanCosts(c:CostSettings):CostSettings{return {hours:c.hours,cpuHour:c.cpuHour,ramHour:c.ramHour,fixedMonthly:c.fixedMonthly,egressGb:c.egressGb,egressRate:c.egressRate,budget:c.budget}}
