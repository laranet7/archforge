export type ArrivalPattern='uniform'|'simultaneous'|'fixed'|'random'
export interface ArrivalSettings {pattern:ArrivalPattern;batchSize:number;minBatch:number;maxBatch:number;intervalMs:number}
export const defaultArrival=():ArrivalSettings=>({pattern:'uniform',batchSize:2,minBatch:5,maxBatch:10,intervalMs:500})
const integer=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isInteger(n)&&n>=min&&n<=max
export function arrivalTimes(count:number,spread:number,seed:number,arrival?:ArrivalSettings):number[]{
 const a=arrival??defaultArrival()
 if(!integer(count,1,1000)||!integer(spread,0,60000)||!['uniform','simultaneous','fixed','random'].includes(a.pattern)||!integer(a.batchSize,1,1000)||!integer(a.minBatch,1,1000)||!integer(a.maxBatch,1,1000)||a.minBatch>a.maxBatch||!integer(a.intervalMs,1,60000))throw Error('arrivalInvalid')
 if(a.pattern==='uniform'||a.pattern==='simultaneous')return Array.from({length:count},(_,i)=>a.pattern==='simultaneous'||count===1?0:spread*i/(count-1))
 let state=(seed^0x6d2b79f5)>>>0
 const times:number[]=[]
 for(let batch=0;times.length<count;batch++){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  const size=a.pattern==='fixed'?a.batchSize:a.minBatch+Math.floor(state/4294967296*(a.maxBatch-a.minBatch+1))
  for(let i=0;i<size&&times.length<count;i++)times.push(batch*a.intervalMs)
 }
 if(times.at(-1)!>240000)throw Error('arrivalDurationLimit')
 return times
}
