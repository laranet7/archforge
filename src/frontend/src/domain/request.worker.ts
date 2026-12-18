import {runRequests,compareRequests,type RequestSettings} from './request-simulation.ts'
import type {Model} from './model.ts'
self.onmessage=(e:MessageEvent<{a:Model;b?:Model;settings:RequestSettings}>)=>{
 try{const {a,b,settings}=e.data;self.postMessage({ok:true,result:b?compareRequests(a,b,settings):runRequests(a,settings)})}
 catch(error){self.postMessage({ok:false,error:error instanceof Error?error.message:'error'})}
}
