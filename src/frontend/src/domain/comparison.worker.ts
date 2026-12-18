import {compare} from './workspace.ts'
import type {Model} from './model.ts'
self.onmessage=(event:MessageEvent<{a:Model;b:Model;seconds:number;same:boolean}>)=>{
 try{const {a,b,seconds,same}=event.data;self.postMessage({result:compare(a,b,seconds,same)})}
 catch(error){self.postMessage({error:error instanceof Error?error.message:'error'})}
}
