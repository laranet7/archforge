import {experiment} from './resilience-labs.ts'
import type {Model} from './model.ts'
self.onmessage=(event:MessageEvent<{model:Model;seconds:number}>)=>{
 try{self.postMessage({ok:true,result:experiment(event.data.model,event.data.seconds)})}catch{self.postMessage({ok:false})}
}
