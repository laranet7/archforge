import type {Endpoint,Model} from './model.ts'

export const MAX_JOURNEY_USERS=1000,MAX_JOURNEY_REQUESTS=6000,MAX_JOURNEY_PROFILES=6,MAX_JOURNEY_STEPS=10,MAX_JOURNEY_DURATION=300000
export type JourneyAuth='public'|'login'|'required'
export type JourneyFailure='stop'|'continue'
export interface JourneyStep {endpointId:string;auth:JourneyAuth;waitMs:number;repeats:number;onError:JourneyFailure}
export interface JourneyProfile {name:string;users:number;steps:JourneyStep[]}
export interface JourneySummary {id:number;profile:string;start:number;end:number;success:boolean;authenticated:boolean;planned:number;executed:number;skipped:number;stopped:boolean;requestIds:number[]}
export interface JourneyMetrics {users:number;success:number;failed:number;stopped:number;skipped:number;planned:number;authenticated:number;p50:number|null;p95:number|null;p99:number|null;profiles:{name:string;users:number;success:number;failed:number;skipped:number}[]}
const int=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max
export const newJourneyStep=(endpointId:string):JourneyStep=>({endpointId,auth:'public',waitMs:0,repeats:1,onError:'stop'})
export const plannedRequests=(profiles:JourneyProfile[])=>profiles.reduce((total,p)=>total+p.users*p.steps.reduce((n,s)=>n+s.repeats,0),0)
export const journeyUsers=(profiles:JourneyProfile[])=>profiles.reduce((total,p)=>total+p.users,0)
export function validateJourneys(model:Model,profiles:unknown):string|null{
 if(!Array.isArray(profiles)||!profiles.length||profiles.length>MAX_JOURNEY_PROFILES)return 'journeyInvalid'
 const ids=new Set(model.workload.endpoints.map(e=>e.id)),names=new Set<string>()
 for(const p of profiles){
  if(!p||typeof p.name!=='string'||!p.name.trim()||p.name.length>60||names.has(p.name.trim())||!int(p.users,1,MAX_JOURNEY_USERS)||!Array.isArray(p.steps)||!p.steps.length||p.steps.length>MAX_JOURNEY_STEPS)return 'journeyInvalid'
  names.add(p.name.trim())
  for(const s of p.steps){
   if(!s||typeof s.endpointId!=='string'||!ids.has(s.endpointId))return 'journeyEndpointMissing'
   if(!['public','login','required'].includes(s.auth)||!['stop','continue'].includes(s.onError)||!int(s.waitMs,0,60000)||!int(s.repeats,1,10))return 'journeyInvalid'
  }
 }
 if(journeyUsers(profiles)>MAX_JOURNEY_USERS||plannedRequests(profiles)>MAX_JOURNEY_REQUESTS)return 'journeyLimit'
 return null
}
const find=(eps:Endpoint[],method:string,path:string)=>eps.find(e=>e.method===method&&e.path===path)
export const isCommerceJourney=(eps:Endpoint[])=>!!(find(eps,'POST','/api/auth/login')&&find(eps,'GET','/api/products')&&find(eps,'POST','/api/cart')&&find(eps,'POST','/api/orders'))
export function defaultJourneys(endpoints:Endpoint[],names={explorers:"Explorers",cart:"Cart visitors",buyers:"Buyers",generic:"User journey"}):JourneyProfile[]{
 if(isCommerceJourney(endpoints)){
  const step=(method:string,path:string,auth:JourneyAuth,waitMs:number):JourneyStep=>({...newJourneyStep(find(endpoints,method,path)!.id),auth,waitMs})
  const login=step('POST','/api/auth/login','login',0),catalog=step('GET','/api/products','required',250),cart=step('POST','/api/cart','required',500),order=step('POST','/api/orders','required',500)
  const inventory=find(endpoints,'POST','/api/inventory/reservations'),payment=find(endpoints,'POST','/api/payments'),purchase=[...(inventory?[step('POST','/api/inventory/reservations','required',250)]:[]),order,...(payment?[step('POST','/api/payments','required',250)]:[])]
  const detail=find(endpoints,'GET','/api/products/15'),browse=detail?[login,catalog,step('GET','/api/products/15','required',250)]:[login,catalog]
  // Independent copies: editing one profile must not mutate another.
  return [{name:names.explorers,users:60,steps:browse},{name:names.cart,users:30,steps:[...browse,cart]},{name:names.buyers,users:10,steps:[...browse,cart,...purchase]}].map(p=>({...p,steps:p.steps.map(s=>({...s}))}))
 }
 return endpoints.length?[{name:names.generic,users:1,steps:[newJourneyStep(endpoints[0]!.id)]}]:[]
}
export function matchJourneyEndpoint(from:Model,to:Model,id:string):Endpoint{
 const ep=from.workload.endpoints.find(e=>e.id===id);if(!ep)throw Error('journeyEndpointMissing')
 const matches=to.workload.endpoints.filter(e=>e.method===ep.method&&e.path===ep.path),match=matches.find(e=>e.id===id)??(matches.length===1?matches[0]:undefined)
 if(!match)throw Error(matches.length>1?'requestComparisonEndpointAmbiguous':'requestComparisonEndpoint')
 return match
}
export function mapJourneyProfiles(from:Model,to:Model,profiles:JourneyProfile[]):JourneyProfile[]{
 const issue=validateJourneys(from,profiles);if(issue)throw Error(issue)
 return profiles.map(p=>({...p,steps:p.steps.map(s=>({...s,endpointId:matchJourneyEndpoint(from,to,s.endpointId).id}))}))
}
