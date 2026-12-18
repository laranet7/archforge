import {initial,gatewayExample,ingest,makeNode,makeEdge,exampleIds,type ExampleId,type Model,type Kind} from './model.ts'
import {labModel} from './resilience-labs.ts'
import type {Key} from '../locales/dict'
export {exampleIds}
export interface Example {id:ExampleId;title:Key;summary:Key;flow:Key;steps:Key;observe:Key;icons:Kind[]}
export const examples:Example[]=[
 {id:'web',title:'exampleWebTitle',summary:'exampleWebSummary',flow:'exampleWebFlow',steps:'exampleWebSteps',observe:'exampleWebObserve',icons:['source','gateway','api','database']},
 {id:'gateway',title:'exampleGatewayTitle',summary:'exampleGatewaySummary',flow:'exampleGatewayFlow',steps:'exampleGatewaySteps',observe:'exampleGatewayObserve',icons:['source','apiGateway','gateway','api']},
 {id:'gatewayChain',title:'exampleChainTitle',summary:'exampleChainSummary',flow:'exampleChainFlow',steps:'exampleChainSteps',observe:'exampleChainObserve',icons:['source','gateway','apiGateway','api','database']},
 {id:'failover',title:'labFailover',summary:'labFailoverHint',flow:'exampleFailoverFlow',steps:'exampleFailoverSteps',observe:'exampleFailoverObserve',icons:['source','gateway','api','database']},
 {id:'breaker',title:'labBreaker',summary:'labBreakerHint',flow:'exampleBreakerFlow',steps:'exampleBreakerSteps',observe:'exampleBreakerObserve',icons:['source','api','circuitBreaker','database']},
 {id:'replicas',title:'labReplicas',summary:'labReplicasHint',flow:'exampleReplicaFlow',steps:'exampleReplicaSteps',observe:'exampleReplicaObserve',icons:['source','replicaRouter','database','database']},
 {id:'shards',title:'labShards',summary:'labShardsHint',flow:'exampleShardFlow',steps:'exampleShardSteps',observe:'exampleShardObserve',icons:['source','shardRouter','database','database']},
]
export function templateModel(id:ExampleId):Model{
 if(id==='web')return initial()
 if(id==='gateway')return gatewayExample()
 if(id!=='gatewayChain')return labModel(id)
 const m=initial();m.exampleId=id;m.title='Load balancer + API Gateway';m.workload.users=180
 m.nodes=[makeNode('source',0,140,'clients'),makeNode('gateway',275,140,'lb'),makeNode('apiGateway',550,140,'gw'),makeNode('api',825,0,'api-a'),makeNode('api',825,280,'api-b'),makeNode('database',1100,140,'db')]
 m.nodes[3]!.data.label='API A';m.nodes[4]!.data.label='API B'
 m.edges=[makeEdge('clients','lb'),makeEdge('lb','gw'),makeEdge('gw','api-a'),makeEdge('gw','api-b'),makeEdge('api-a','db'),makeEdge('api-b','db')]
 return ingest(m)
}
