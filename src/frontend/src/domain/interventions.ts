import type {Model} from './model.ts'
export const MAX_INTERVENTIONS=256
export interface Intervention {targetType:'node'|'edge';targetId:string;offline:boolean;atMs:number;observed?:{success:number;failed:number;unit:'requests'|'rps'}}
export type InterventionAction=Pick<Intervention,'targetType'|'targetId'|'offline'>
export function validateIntervention(model:Model,action:InterventionAction):boolean{
 return !!action&&typeof action.offline==='boolean'&&((action.targetType==='node'&&model.nodes.some(n=>n.id===action.targetId))||(action.targetType==='edge'&&model.edges.some(e=>e.id===action.targetId)))
}
export function replayInterventions(rows:readonly Intervention[],clock:number){
 const nodes=new Set<string>(),edges=new Set<string>()
 for(const row of rows){if(row.atMs>clock)continue;const set=row.targetType==='node'?nodes:edges;if(row.offline)set.add(row.targetId);else set.delete(row.targetId)}
 return {nodes,edges}
}
