import {runRequests,compareRequests,createRequestRun,type RequestSettings} from './request-simulation.ts'
import type {Model} from './model.ts'
import type {InterventionAction} from './interventions.ts'
type Command={a:Model;b?:Model;settings:RequestSettings;live?:boolean}|{cmd:'advance';delta:number;step?:boolean}|{cmd:'intervene';action:InterventionAction}
let live:ReturnType<typeof createRequestRun>|undefined
self.onmessage=(e:MessageEvent<Command>)=>{
 try{
  const data=e.data
  if('cmd'in data){
   if(!live)throw Error('interventionInvalid')
   if(data.cmd==='intervene')live.intervene(data.action)
   else {if(!Number.isFinite(data.delta)||data.delta<0||data.delta>60000)throw Error('requestSettingsInvalid');live.advance(data.step?live.nextEvent:live.clock+data.delta,data.step)}
   const finished=live.done();self.postMessage({ok:true,live:true,finished,clock:live.clock,result:live.snapshot()});if(finished)live=undefined
  }else if(data.live){
   live=createRequestRun(data.a,data.settings);live.advance(0)
   const finished=live.done();self.postMessage({ok:true,live:true,finished,clock:live.clock,result:live.snapshot()});if(finished)live=undefined
  }else self.postMessage({ok:true,result:data.b?compareRequests(data.a,data.b,data.settings):runRequests(data.a,data.settings)})
 }catch(error){live=undefined;self.postMessage({ok:false,error:error instanceof Error?error.message:'error'})}
}
