import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,makeNode,makeEdge,ingest,validate,type Model} from './model.ts'
import {simulate,freshState,type Result} from './simulation.ts'
import {defaultBreaker,hashShard,faultEffects,type FaultEvent} from './resilience-model.ts'
import {labModel,labs,experiment,impact,technicalConfiguration} from './resilience-labs.ts'
import {deserialize,workspace,activeScenario,snapshot} from './workspace.ts'
import {infrastructure} from './costs.ts'
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`)
const fault=(targetId:string,kind:FaultEvent['kind']='outage',value=100,startSec=0,durationSec=1,targetType:FaultEvent['targetType']='node'):FaultEvent=>({id:'fault-'+targetId+'-'+kind,targetId,targetType,kind,value,startSec,durationSec})
function small():Model{const m=initial();m.workload.users=100;m.workload.interactions=1;m.workload.endpoints=m.workload.endpoints.map(e=>({...e,complexity:1,durationFactor:1}));m.nodes=[makeNode('source',0,0,'s'),makeNode('api',1,0,'api'),makeNode('sink',2,0,'t')];m.edges=[makeEdge('s','api','in'),makeEdge('api','t','out')];return m}
function run(m:Model,count:number,trace?:string):Result[]{let state=freshState();const results:Result[]=[];for(let i=0;i<count;i++){const r=simulate(m,state,1,trace);near(r.offered+results.reduce((v,r,i)=>i===results.length-1?v+r.backlog:v,0),r.completed+r.failed+r.backlog);state=r.state;results.push(r)}return results}
test('fault windows are half-open, node outage recovers; graph never mutated',()=>{
 const m=small();m.faults=[fault('api','outage',100,1,2)]
 const before=JSON.stringify(m),r=run(m,4)
 assert.deepEqual(r.map(r=>r.completed),[100,0,0,100])
 assert.deepEqual(r.map(r=>r.activeFaults.length),[0,1,1,0]);assert.equal(JSON.stringify(m),before)
 assert.deepEqual(r[1]!.node.api!.faultIds,['fault-api-outage'])
})
test('overlapping capacity and latency effects are deterministic, bounded and observable',()=>{
 const m=small();m.nodes[1]!.data.config.limitRps=100;m.faults=[fault('api','capacity',50),{...fault('api','capacity',70),id:'capacity-2'},fault('api','latency',75)]
 const r=simulate(m);near(r.completed,50);near(r.failed,50);near(r.node.api!.capacity,50);assert.ok(r.latencyMs>90)
 assert.equal(faultEffects(m.faults,0).nodes.get('api')!.capacityFactor,.5)
 assert.deepEqual(simulate(m),r)
})
test('partial edge loss is not propagated as completed; trace and total conserve rates',()=>{
 const m=small();m.faults=[fault('in','loss',25,0,1,'edge'),{...fault('in','loss',20,0,1,'edge'),id:'loss2'}]
 const r=simulate(m,freshState(),1,'ep1')
 near(r.edgeAttempt.in!,100);near(r.edge.in!,60);near(r.edgeDropped.in!,40);near(r.completed,60);near(r.failed,40)
 near(r.trace!.offered,80);near(r.trace!.completed,48);near(r.trace!.failed,32)
 assert.ok(r.trace!.events.some(e=>e.reason==='edgeFault'&&e.edgeId==='in'))
 near(impact(m,'edge','in',r).observed503,40)
})
test('health-aware load balancer routes around failed link; disabled checks cause loss',()=>{
 const m=initial();m.workload.users=100;m.workload.interactions=1;m.faults=[fault('e2','outage',100,0,1,'edge')]
 let r=simulate(m);near(r.edge.e2!,0);near(r.edge.e3!,100);near(r.failed,0)
 m.nodes[1]!.data.config.healthCheck=false;r=simulate(m);near(r.edgeDropped.e2!,50);near(r.failed,50)
})
test('temporary queue outage retains old work, rejects new arrivals, and preserves selected trace accounting',()=>{
 const m=small();m.nodes[1]=makeNode('queue',1,0,'api');m.nodes[1]!.data.config.limitRps=50;m.faults=[fault('api','outage',100,1,1)]
 const [a,b,c]=run(m,3,'ep1');near(a!.backlog,50);near(b!.backlog,50);near(b!.failed,100);near(c!.backlog,100)
 near(a!.trace!.backlog,40);near(b!.trace!.backlog,40);near(b!.trace!.failed,80);near(c!.trace!.offered+b!.trace!.backlog,c!.trace!.completed+c!.trace!.failed+c!.trace!.backlog)
})
test('breaker opens after consecutive bad ticks, limits probe, reopens and eventually recovers',()=>{
 const m=small();m.nodes[1]=makeNode('circuitBreaker',1,0,'api');m.nodes[1]!.data.config.breaker={...defaultBreaker(),badTicks:2,cooldownSec:2,probeRps:10}
 m.faults=[fault('t','outage',100,0,6)]
 const r=run(m,10)
 assert.equal(r[0]!.node.api!.breakerPhase,'closed');assert.equal(r[1]!.node.api!.breakerNextPhase,'open')
 assert.equal(r[2]!.node.api!.breakerPhase,'open');near(r[2]!.edge.out!,0)
 assert.equal(r[4]!.node.api!.breakerPhase,'halfOpen');near(r[4]!.edge.out!,10);assert.equal(r[4]!.node.api!.breakerNextPhase,'open')
 assert.equal(r[7]!.node.api!.breakerPhase,'halfOpen');near(r[7]!.completed,10);assert.equal(r[7]!.node.api!.breakerNextPhase,'closed')
 near(r[8]!.completed,100)
})
test('breaker with no or ambiguous dependency rejects requests, no phantom success',()=>{
 const m=small();m.nodes[1]=makeNode('circuitBreaker',1,0,'api');m.edges=m.edges.filter(e=>e.id!=='out');let r=simulate(m);near(r.failed,100);near(r.completed,0)
 m.nodes.push(makeNode('sink',2,1,'t2'));m.edges.push(makeEdge('api','t','out'),makeEdge('api','t2','out2'));r=simulate(m);near(r.failed,100)
})
test('breaker feedback includes loss on protected edge; auth rejection is not counted as 503',()=>{
 const m=small();m.nodes[1]=makeNode('circuitBreaker',1,0,'api');m.nodes[1]!.data.config.breaker={...defaultBreaker(),badTicks:1}
 m.faults=[fault('out','loss',80,0,1,'edge')]
 const r=simulate(m);near(r.node.api!.breakerErrorPct!,80);assert.equal(r.node.api!.breakerNextPhase,'open')
 const noFault=small();noFault.nodes[1]=makeNode('circuitBreaker',1,0,'api');noFault.nodes[2]=makeNode('apiGateway',2,0,'t');noFault.nodes[2]!.data.config.authRequired=true;noFault.workload.endpoints.forEach(e=>e.credentialsPct=0);noFault.nodes.push(makeNode('sink',3,0,'end'));noFault.edges.push(makeEdge('t','end','end'))
 const z=simulate(noFault);near(z.status[401],100);assert.equal(z.node.api!.breakerNextPhase,'closed')
})
test('read/write routing respects lag, primary outage and optional fallback',()=>{
 const m=labModel('replicas');m.faults=[];const r=simulate(m)
 near(r.edge['router-primary']!,90);near(r.edge['router-replica-a']!,270);near(r.edge['router-replica-b']!,0)
 m.faults=[fault('primary')];let a=simulate(m);near(a.completed,270);near(a.failed,90);near(a.edge['router-replica-a']!,270)
 m.faults=[fault('replica-a')];a=simulate(m);near(a.edge['router-primary']!,360)
 m.nodes[1]!.data.config.replica!.readFallback=false;a=simulate(m);near(a.completed,90);near(a.failed,270)
})
test('replay consumes modeled capacity in following tick but does not add HTTP responses',()=>{
 const m=labModel('replicas');m.faults=[];m.nodes.find(n=>n.id==='replica-a')!.data.config.limitRps=300
 const [first,second]=run(m,2)
 near(first!.completed,360);near(first!.state.replication['router-replica-a']!,90)
 near(second!.node['replica-a']!.replicationDemand,90);near(second!.node['replica-a']!.replicationApplied,90);near(second!.edgeReplayApplied['router-replica-a']!,90)
 near(second!.completed,300);near(second!.failed,60)
})
test('missing or duplicate primary does not silently promote a replica',()=>{
 const m=labModel('replicas');m.faults=[];m.edges.find(e=>e.id==='router-primary')!.data.replicaRole='replica'
 const r=simulate(m);near(r.failed,90);near(r.completed,270)
 m.edges.find(e=>e.id==='router-primary')!.data.replicaRole='primary';m.edges.find(e=>e.id==='router-replica-a')!.data.replicaRole='primary'
 assert.ok(simulate(m).failed>=90)
})
test('sharding fixed key is deterministic, missing shard is not reassigned',()=>{
 const m=labModel('shards');m.faults=[];m.workload.endpoints.forEach(e=>{e.shardKey='same-key'})
 const index=hashShard('same-key',3),r=simulate(m);near(r.edge['router-shard-'+index]!,360)
 for(let i=0;i<3;i++)if(i!==index)near(r.edge['router-shard-'+i]!,0)
 m.edges=m.edges.filter(e=>e.id!=='router-shard-'+index);const missing=simulate(m);near(missing.failed,360);near(missing.completed,0)
})
test('uniform sharding allocates to all logical partitions including missing ones',()=>{
 const m=labModel('shards');m.faults=[];m.workload.endpoints.forEach(e=>e.shardKey='');m.edges=m.edges.filter(e=>e.id!=='router-shard-1')
 const r=simulate(m);near(r.edge['router-shard-0']!,120);near(r.edge['router-shard-2']!,120);near(r.failed,120);near(r.completed,240)
})
test('fault import rejects orphan IDs, invalid kind, limits, invalid configs and strips unknown properties',()=>{
 const m=small();m.faults=[fault('api')];const raw={...m,faults:[{...m.faults[0],script:'do not execute'}]}
 assert.equal('script' in ingest(raw).faults![0]!,false);assert.deepEqual(validate({...m,faults:[fault('absent')]}),['invalidFault'])
 assert.deepEqual(validate({...m,faults:[fault('in','capacity',50,0,1,'edge')]}),['invalidFault'])
 assert.deepEqual(validate({...m,faults:[fault('api','outage',100,120)]}),['invalidFault'])
 assert.deepEqual(validate({...m,faults:Array.from({length:33},(_,i)=>({...fault('api'),id:'x'+i}))}),['invalidFault'])
 m.nodes[1]!.data.config.breaker={...defaultBreaker(),badTicks:1.5};assert.deepEqual(validate(m),['invalidConfig'])
})
test('lab models and snapshots preserve fault and policy configuration independently',()=>{
 for(const id of labs){const m=labModel(id);assert.deepEqual(validate(m),[]);assert.ok(m.faults?.length);const w=workspace(m);snapshot(activeScenario(w),'lab snapshot',m);const parsed=deserialize(w);assert.deepEqual(activeScenario(parsed).model.faults,m.faults)}
 const m=labModel('breaker'),json=JSON.parse(technicalConfiguration(m,'node','breaker'));assert.equal(json.illustrative,true);assert.equal(json.config.breaker.probeRps,30)
 assert.equal(JSON.parse(infrastructure(m)).simulationFaults.length,1)
})
test('experiment compares independent equal workload, exposes observed recovery and unchanged original',()=>{
 const m=labModel('breaker'),before=JSON.stringify(m),r=experiment(m,30);assert.equal(r.ticks.length,30);assert.ok(r.extraFailed>0);assert.ok(r.baselineCompleted>r.completed);assert.notEqual(r.recoverySec,null)
 assert.equal(JSON.stringify(m),before);assert.deepEqual(experiment(m,30),r);assert.equal(experiment(m,5).recoverySec,null)
})
