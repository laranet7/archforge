import {computed,ref,shallowRef,watch,onBeforeUnmount,type Ref} from 'vue'
import {ingest,type Model} from './model'
import type {Translate} from '../locales/dict'
import {defaultJourneys,validateJourneys} from './journey-model'
import {defaultRequestSettings,requestEligibility,type RequestReport,type Span,type RequestSettings,type RequestMetrics,type RequestMode} from './request-simulation'
export interface Particle {id:number;progress:number;color:string}
export interface RequestVisual {enabled:boolean;edges:Map<string,Particle[]>;nodes:Map<string,{processing:number;waiting:number}>}
export const particleColor=(s:Span)=>s.phase==='background'?'#fbbf24':s.phase==='request'?'#60a5fa':(s.code??200)>=400?'#fb7185':'#34d399'
export function useRequestLab(model:Ref<Model>,speed:Ref<number>,t:Translate){
 const mode=ref<'continuous'|RequestMode>('continuous'),settings=ref<RequestSettings>(defaultRequestSettings()),report=shallowRef<RequestReport|null>(null),busy=ref(false),playing=ref(false),clock=ref(0),selected=ref(0),selectedSession=ref(0),error=ref(''),sound=ref(false)
 let worker:Worker|undefined,raf=0,last=0,elapsed=0,audio:AudioContext|undefined,lastTone=0,lastAudible=0
 const eligibility=computed(()=>requestEligibility(model.value)||(mode.value==='journey'?validateJourneys(model.value,settings.value.journeys):null))
 const defaults=()=>defaultJourneys(model.value.workload.endpoints,{explorers:t('journeyExplorers'),cart:t('journeyCartVisitors'),buyers:t('journeyBuyers'),generic:t('journeyMode')})
 const trace=computed(()=>report.value?.traces.find(tr=>tr.id===selected.value))
 const session=computed(()=>report.value?.sessions?.find(s=>s.id===selectedSession.value))
 const sessionTraces=computed(()=>session.value?report.value?.traces.filter(tr=>tr.sessionId===session.value!.id)??[]:[])
 const sessionSpans=computed(()=>sessionTraces.value.flatMap(tr=>tr.spans).sort((a,b)=>a.start-b.start||a.id-b.id))
 const focusSpans=computed(()=>trace.value?.spans??(session.value?sessionSpans.value:report.value?.spans??[]))
 const sampleSpans=computed(()=>{
  if(trace.value)return trace.value.spans
  if(session.value)return sessionSpans.value
  const r=report.value;if(!r)return []
  if(!r.sessions)return r.traces.slice(0,24).flatMap(tr=>tr.spans)
  // Sample representative sessions across profiles, including late steps (e.g. orders).
  const first=new Map<string,number>();for(const u of r.sessions)if(!first.has(u.profile))first.set(u.profile,u.id)
  const max=Math.max(1,Math.floor(24/Math.max(1,first.size)))
  return [...first.values()].flatMap(id=>{const rows=r.traces.filter(tr=>tr.sessionId===id);return (rows.length<=max?rows:Array.from({length:max},(_,i)=>rows[Math.round(i*(rows.length-1)/Math.max(1,max-1))]!)).flatMap(tr=>tr.spans)})
 })
 const range=computed(()=>({start:trace.value?.start??session.value?.start??0,end:trace.value?trace.value.spans.reduce((max,s)=>Math.max(max,s.end),trace.value.end):session.value?sessionSpans.value.reduce((max,s)=>Math.max(max,s.end),session.value.end):report.value?.duration??0}))
 // Focused traces get a readable time warp: every distinct event boundary is visible.
 const timeline=computed(()=>{
  const {start,end}=range.value
  if(end<=start)return [{real:0,sim:start}]
  if(!trace.value&&!session.value)return [{real:0,sim:start},{real:Math.max(5000,Math.min(18000,end-start)),sim:end}]
  const times=[...new Set([start,end,...focusSpans.value.flatMap(s=>[s.start,s.end])])].sort((a,b)=>a-b),knots=[{real:0,sim:times[0]!}]
  for(let i=1;i<times.length;i++){const dt=times[i]!-times[i-1]!;knots.push({real:knots.at(-1)!.real+Math.min(1500,Math.max(180,dt*4)),sim:times[i]!})}
  return knots
 })
 const boundaryTimes=computed(()=>[...new Set(focusSpans.value.flatMap(s=>[s.start,s.end]))].sort((a,b)=>a-b))
 const visual=computed<RequestVisual>(()=>{
  const edges=new Map<string,Particle[]>(),nodes=new Map<string,{processing:number;waiting:number}>()
  if(mode.value==='continuous'||!report.value)return {enabled:false,edges,nodes}
  const time=clock.value
  for(const s of sampleSpans.value){
   if(time<s.start||time>=s.end)continue
   if(s.edgeId){const values=edges.get(s.edgeId)??[];if(values.length<12){const p=(time-s.start)/(s.end-s.start);values.push({id:s.id,progress:s.phase==='response'?1-p:p,color:particleColor(s)});edges.set(s.edgeId,values)}}
   if(s.nodeId&&(s.phase==='process'||s.phase==='wait')){const counts=nodes.get(s.nodeId)??{processing:0,waiting:0};if(s.phase==='process')counts.processing++;else counts.waiting++;nodes.set(s.nodeId,counts)}
  }
  return {enabled:true,edges,nodes}
 })
 function stop(){playing.value=false;if(raf)cancelAnimationFrame(raf);raf=0;last=0}
 function cancel(){worker?.terminate();worker=undefined;busy.value=false}
 function reset(){stop();cancel();report.value=null;selected.value=0;selectedSession.value=0;clock.value=0;elapsed=0;error.value='';lastAudible=0}
 function prepareAudio(){if(!sound.value)return;try{audio??=new AudioContext();void audio.resume().catch(()=>{})}catch{/* playback remains usable */}}
 function tone(freq=520){if(!sound.value||!audio||audio.state!=='running'||performance.now()-lastTone<100)return;lastTone=performance.now();try{const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.025,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.09);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.1)}catch{/* audio is optional */}}
 function simAt(real:number){const knots=timeline.value,at=knots.findIndex(k=>k.real>=real);if(at<=0)return at===0?knots[0]!.sim:knots.at(-1)!.sim;const a=knots[at-1]!,b=knots[at]!;return a.sim+(b.sim-a.sim)*(real-a.real)/(b.real-a.real)}
 function realAt(sim:number){const knots=timeline.value,at=knots.findIndex(k=>k.sim>=sim);if(at<=0)return at===0?0:knots.at(-1)!.real;const a=knots[at-1]!,b=knots[at]!;return a.real+(b.real-a.real)*(sim-a.sim)/(b.sim-a.sim)}
 function seek(value:number){clock.value=Math.max(range.value.start,Math.min(range.value.end,value));elapsed=realAt(clock.value);lastAudible=clock.value}
 function tick(time:number){if(!playing.value)return;if(last)elapsed+=Math.min(100,time-last)*speed.value;last=time;clock.value=simAt(elapsed)
  if(sound.value&&clock.value>lastAudible){const event=sampleSpans.value.find(s=>s.end>lastAudible&&s.end<=clock.value);if(event)tone(event.code&&event.code>=400?220:event.phase==='response'?740:490);lastAudible=clock.value}
  if(elapsed>=timeline.value.at(-1)!.real){seek(range.value.end);stop();return}raf=requestAnimationFrame(tick)
 }
 function play(){if(!report.value)return;prepareAudio();if(clock.value>=range.value.end)seek(range.value.start);playing.value=true;last=0;raf=requestAnimationFrame(tick)}
 function focus(id:number){stop();selected.value=id;if(id&&trace.value?.sessionId)selectedSession.value=trace.value.sessionId;seek(range.value.start)}
 function focusSession(id:number){stop();selected.value=0;selectedSession.value=id;seek(range.value.start)}
 function step(){if(!report.value)return;stop();prepareAudio();const next=boundaryTimes.value.find(t=>t>clock.value+1e-8);seek(next??range.value.end);tone()}
 function toggle(){
  if(playing.value){stop();return}if(busy.value)return;if(report.value){play();return}
  if(eligibility.value){error.value=eligibility.value;return}
  prepareAudio();error.value='';busy.value=true
  try{const input=ingest(model.value),opts={...JSON.parse(JSON.stringify(settings.value)) as RequestSettings,mode:mode.value==='continuous'?'single' as const:mode.value,endpointId:settings.value.endpointId||input.workload.endpoints[0]?.id||''}
   const current=new Worker(new URL('./request.worker.ts',import.meta.url),{type:'module'});worker=current
   current.onmessage=e=>{if(worker!==current)return;cancel();if(e.data.ok){report.value=e.data.result as RequestReport;if(opts.mode==='journey'){const longest=report.value.sessions?.reduce((a,b)=>a.planned>=b.planned?a:b);focusSession(longest?.id??0)}else focus(opts.mode==='single'?1:0);play()}else error.value=e.data.error}
   current.onerror=()=>{if(worker===current){cancel();error.value='error'}}
   current.postMessage({a:input,settings:opts})
  }catch(e){cancel();error.value=e instanceof Error?e.message:'error'}
 }
 function rerun(){reset();toggle()}
 watch(mode,reset)
 watch(settings,reset,{deep:true})
 watch(()=>JSON.stringify(model.value.workload.endpoints.map(e=>[e.id,e.method,e.path])),()=>{if(!model.value.workload.endpoints.some(e=>e.id===settings.value.endpointId))settings.value.endpointId=model.value.workload.endpoints[0]?.id??'';if(!settings.value.journeys?.length||validateJourneys(model.value,settings.value.journeys)==='journeyEndpointMissing')settings.value.journeys=defaults()},{immediate:true})
 function resetJourneys(){settings.value.journeys=defaults()}
 watch(sound,value=>{if(value)prepareAudio()})
 onBeforeUnmount(()=>{reset();if(audio)void audio.close().catch(()=>{})})
 return {mode,settings,report,busy,playing,clock,selected,selectedSession,error,sound,eligibility,trace,session,sessionTraces,range,visual,stop,reset,toggle,rerun,step,seek,focus,focusSession,resetJourneys}
}
export type RequestLab=ReturnType<typeof useRequestLab>
export type ComparisonResult={a:RequestMetrics;b:RequestMetrics}
