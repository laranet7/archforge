import {analyze} from './recommendations.ts'
import {sweep} from './benchmarks.ts'
import type {Model} from './model.ts'
self.onmessage=(event:MessageEvent<{mode:'advice'|'sweep';model:Model;seconds:number}>)=>{
 try{self.postMessage({ok:true,mode:event.data.mode,value:event.data.mode==='advice'?analyze(event.data.model):sweep(event.data.model,event.data.seconds)})}
 catch{self.postMessage({ok:false})}
}
