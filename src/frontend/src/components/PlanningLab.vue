<script setup lang="ts">
import {computed,inject,onMounted,onBeforeUnmount,ref} from 'vue'
import NumberField from './NumberField.vue'
import {ingest,makeNode,uid,type Model} from '../domain/model'
import {composeDraft,estimate,infrastructure} from '../domain/costs'
import {calibrate,HEADER,parseMeasurements,parseReport,type ObservedReport,type SweepPoint} from '../domain/benchmarks'
import {defaultCosts,type Measurement} from '../domain/planning-model'
import {simulate} from '../domain/simulation'
import type {Analysis,Action} from '../domain/recommendations'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
import {confirmationKey} from './confirmation'
const ask=inject(confirmationKey)!
type Tab='advice'|'benchmarks'|'costs'|'templates'
const props=defineProps<{model:Model;initialTab:Tab;selectedNodeId?:string}>()
const emit=defineEmits<{close:[];update:[Model];alternative:[Model,string]}>()
const t=inject(translationKey)!
const tab=ref<Tab>(props.initialTab),dialog=ref<HTMLDialogElement|null>(null),draft=ref(ingest(props.model)),busy=ref(false),error=ref(''),notice=ref('')
const analysis=ref<Analysis|null>(null),points=ref<SweepPoint[]>([]),seconds=ref(10)
const measurements=ref<Measurement[]>([]),sampleIndex=ref(0),observed=ref<ObservedReport|null>(null),templateName=ref('')
const targetNodes=computed(()=>draft.value.nodes.filter(n=>!['source','sink'].includes(n.data.kind)))
const targetId=ref(targetNodes.value.find(n=>n.id===props.selectedNodeId)?.id??targetNodes.value[0]?.id??'')
const selectedSample=computed(()=>measurements.value[sampleIndex.value])
const targetNode=computed(()=>targetNodes.value.find(n=>n.id===targetId.value))
const costs=ref(draft.value.costs??defaultCosts()),costModel=computed(()=>({...draft.value,costs:costs.value})),costEstimate=computed(()=>estimate(costModel.value))
const tabs:[Tab,Key][]=[['advice','recommendations'],['benchmarks','benchmarks'],['costs','costsExport'],['templates','customTemplates']]
const reasons:Record<Action,Key>={scaleCpu:'scaleCpuWhy',scaleMemory:'scaleMemoryWhy',raiseCapacity:'raiseCapacityWhy',replica:'replicaWhy',cacheReads:'cacheReadsWhy',reviewQueue:'reviewQueueWhy',reviewAuth:'reviewAuthWhy',reviewRoutes:'reviewRoutesWhy',reviewQuota:'reviewQuotaWhy',reviewHealth:'reviewHealthWhy'}
const number=(n:number)=>Number.isFinite(n)?Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n):'∞'
const usd=(n:number)=>Intl.NumberFormat(undefined,{style:'currency',currency:'USD',maximumFractionDigits:2}).format(n)
let worker:Worker|undefined,timeout:ReturnType<typeof setTimeout>|undefined
function cancelWork(){worker?.terminate();worker=undefined;clearTimeout(timeout);busy.value=false}
function compute(mode:'advice'|'sweep'){
 cancelWork();error.value='';busy.value=true
 if(mode==='advice')analysis.value=null;else points.value=[]
 try{
  worker=new Worker(new URL('../domain/planning.worker.ts',import.meta.url),{type:'module'})
  worker.onmessage=event=>{const response=event.data;cancelWork();if(!response.ok){error.value=t('trialFailed');return}if(response.mode==='advice')analysis.value=response.value;else points.value=response.value}
  worker.onerror=()=>{cancelWork();error.value=t('trialFailed')}
  worker.postMessage({mode,model:ingest(draft.value),seconds:seconds.value})
  timeout=setTimeout(()=>{cancelWork();error.value=t('trialFailed')},20000)
 }catch{cancelWork();error.value=t('trialFailed')}
}
onMounted(()=>{dialog.value?.showModal();if(tab.value==='advice')compute('advice')})
onBeforeUnmount(cancelWork)
function changeTab(next:Tab){cancelWork();error.value='';notice.value='';tab.value=next;if(next==='advice'&&!analysis.value)compute('advice')}
function update(m:Model,message:string){cancelWork();draft.value=ingest(m);analysis.value=null;points.value=[];emit('update',draft.value);notice.value=message;error.value=''}
function download(name:string,content:string,type='application/json'){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function importFile(event:Event,mode:'measurements'|'report'){
 const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return
 try{if(file.size>120000)throw Error();const text=await file.text();if(mode==='measurements'){measurements.value=parseMeasurements(text);sampleIndex.value=0}else observed.value=parseReport(JSON.parse(text));error.value=''}
 catch{error.value=t(mode==='measurements'?'invalidMeasurement':'invalidReport')}finally{input.value=''}
}
const candidateCalibration=computed(()=>{try{return targetId.value&&selectedSample.value?calibrate(draft.value,targetId.value,selectedSample.value).nodes.find(n=>n.id===targetId.value)?.data.config:undefined}catch{return undefined}})
async function applyCalibration(){if(!selectedSample.value||!targetId.value||!candidateCalibration.value)return;if(!await ask({title:t('confirmTitle'),message:t('confirmCalibration'),accept:t('confirmAction'),cancel:t('cancelAction'),danger:true}))return;try{update(calibrate(draft.value,targetId.value,selectedSample.value),t('calibrated'))}catch{error.value=t('invalidMeasurement')}}
function saveCosts(){try{update(costModel.value,t('appliedLab'))}catch{error.value=t('invalidCosts')}}
function saveTemplate(){
 try{
  const node=targetNode.value,name=templateName.value.trim();if(!node||!name||name.length>120)throw Error()
  const next=ingest(draft.value);next.templates=[...(next.templates??[]),{id:uid(),name,kind:node.data.kind,technology:node.data.technology,config:structuredClone(ingest(draft.value).nodes.find(n=>n.id===node.id)!.data.config)}]
  update(next,t('templateSaved'));templateName.value=''
 }catch{error.value=t('invalidTemplates')}
}
function insertTemplate(id:string){
 try{const next=ingest(draft.value),template=next.templates?.find(item=>item.id===id);if(!template)throw Error()
  const n=makeNode(template.kind,Math.min(99500,Math.max(0,...next.nodes.map(v=>v.position.x))+245),120);n.data={kind:template.kind,label:template.name,technology:template.technology,config:structuredClone(template.config)};next.nodes.push(n);update(next,t('appliedLab'));targetId.value=n.id
 }catch{error.value=t('documentLimit')}
}
function deleteTemplate(id:string){const next=ingest(draft.value);next.templates=next.templates?.filter(item=>item.id!==id);update(next,t('appliedLab'))}
const baselineModel=computed(()=>simulate(draft.value))
const differences=computed(()=>{
 const map:Record<string,{resource:string;delta:number}>={}
 const base=estimate(draft.value)
 for(const rec of analysis.value?.recommendations??[]){
  if(!rec.candidate)continue
  const next=estimate(rec.candidate),before=base.nodes.find(n=>n.id===rec.nodeId),after=next.nodes.find(n=>n.id===rec.nodeId)
  let resource=''
  if(before&&after&&before.cores!==after.cores)resource=before.cores+' → '+after.cores+' vCPU'
  if(before&&after&&before.memoryMb!==after.memoryMb)resource=number(before.memoryMb)+' → '+number(after.memoryMb)+' MiB'
  if(rec.action==='raiseCapacity')resource=number(draft.value.nodes.find(n=>n.id===rec.nodeId)!.data.config.limitRps)+' → '+number(rec.candidate.nodes.find(n=>n.id===rec.nodeId)!.data.config.limitRps)+' RPS'
  if(rec.candidate.nodes.length!==draft.value.nodes.length)resource=draft.value.nodes.length+' → '+rec.candidate.nodes.length+' '+t('node')
  map[rec.id]={resource,delta:next.total-base.total}
 }
 return map
})
const sweepMax=computed(()=>Math.max(1,...points.value.map(p=>p.result.offered)))
const costFields:{key:keyof ReturnType<typeof defaultCosts>;label:Key;max:number;step:number}[]=[{key:'hours',label:'hoursMonth',max:744,step:1},{key:'cpuHour',label:'cpuHour',max:10000,step:.001},{key:'ramHour',label:'ramHour',max:10000,step:.001},{key:'fixedMonthly',label:'fixedMonthly',max:1e7,step:.01},{key:'egressGb',label:'egressGb',max:1e9,step:1},{key:'egressRate',label:'egressRate',max:10000,step:.001},{key:'budget',label:'budget',max:1e12,step:1}]
</script>
<template>
<dialog ref="dialog" class="workspace-dialog planning-dialog" @cancel.prevent="emit('close')">
 <header class="manager-header"><div><h2>{{t('planning')}}</h2><p class="hint">{{draft.title}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
 <div class="manager-tabs lab-tabs"><button v-for="[id,key] in tabs" :key="id" :class="{active:tab===id}" @click="changeTab(id)">{{t(key)}}</button></div>
 <p v-if="error" role="alert" class="manager-error">{{error}}</p><p v-if="notice" role="status" class="lab-notice">{{notice}}</p>
 <div class="manager-scroll lab-scroll">
  <section v-if="tab==='advice'" class="manager-section">
   <div class="lab-intro"><p class="hint">{{t('recommendHint')}}</p><UButton :loading="busy" icon="i-lucide-lightbulb" @click="compute('advice')">{{t('analyze')}}</UButton></div>
   <div v-if="analysis" class="lab-summary">
    <div><span>{{t('offered')}}</span><strong>{{number(analysis.baseline.offered)}} <small>RPS</small></strong></div>
    <div><span>{{t('completed')}}</span><strong class="good">{{number(analysis.baseline.completed)}} <small>RPS</small></strong></div>
    <div><span>{{t('failed')}}</span><strong class="bad">{{number(analysis.baseline.failed)}} <small>RPS</small></strong></div>
    <div><span>{{t('latency')}}</span><strong>{{number(analysis.baseline.latency)}} <small>ms</small></strong></div>
   </div>
   <p v-if="busy" class="manager-empty">{{t('analyzing')}}</p>
   <p v-else-if="analysis&&!analysis.recommendations.length" class="manager-empty">{{t('noRecommendations')}}</p>
   <article v-for="rec in analysis?.recommendations??[]" :key="rec.id" class="lab-recommendation">
    <div class="lab-rec-head"><span class="lab-severity" :class="rec.severity"><UIcon name="i-lucide-alert-triangle"/> {{t(rec.severity)}}</span><strong>{{rec.label}} · {{t(rec.action)}}</strong></div>
    <p class="hint">{{t(reasons[rec.action])}}</p>
    <div class="lab-evidence"><span>{{t('offered')}} <b>{{number(rec.incoming)}} RPS</b></span><span>{{t('capacity')}} <b>{{number(rec.capacity)}} RPS</b></span><span>{{t('failed')}} <b>{{number(rec.dropped)}} RPS</b></span></div>
    <template v-if="rec.comparison&&analysis&&rec.candidate">
     <div v-if="differences[rec.id]" class="lab-evidence"><span>{{t('resourceChange')}} <b>{{differences[rec.id]!.resource}}</b></span><span>{{t('costDelta')}} <b>{{usd(differences[rec.id]!.delta)}}</b></span></div><div class="trial-chart">
      <div><span>{{t('baseline')}}</span><i :style="{width:Math.min(100,analysis.baseline.completed/Math.max(1,analysis.baseline.offered)*100)+'%'}"/><b>{{number(analysis.baseline.completed)}} RPS</b></div>
      <div><span>{{t('alternative')}}</span><i class="after" :style="{width:Math.min(100,rec.comparison.completed/Math.max(1,analysis.baseline.offered)*100)+'%'}"/><b>{{number(rec.comparison.completed)}} RPS</b></div>
     </div>
     <div class="lab-evidence"><span>Δ {{t('completed')}} <b :class="rec.comparison.completed>analysis.baseline.completed?'good':'muted'">{{number(rec.comparison.completed-analysis.baseline.completed)}} RPS</b></span><span>{{t('failed')}} <b>{{number(rec.comparison.failed)}} RPS</b></span><span>{{t('latency')}} <b>{{number(rec.comparison.latency)}} ms</b></span></div>
     <p v-if="rec.comparison.completed<=analysis.baseline.completed" class="hint">{{t('noGain')}}</p>
     <UButton color="primary" variant="outline" size="sm" icon="i-lucide-git-compare" @click="emit('alternative',ingest(rec.candidate),t(rec.action))">{{t('saveAlternative')}}</UButton>
    </template>
    <span v-else class="hint">{{t('manualReview')}}</span>
   </article>
  </section>
  <section v-else-if="tab==='benchmarks'" class="manager-section">
   <div class="lab-panel"><h3>{{t('measurementImport')}}</h3><p class="hint">{{t('measurementHint')}}</p>
    <div class="manager-row"><label class="field grow">{{t('sampleCsv')}}<input type="file" accept=".csv,text/csv" @change="importFile($event,'measurements')"/></label><UButton variant="outline" color="neutral" @click="download('archforge-measurement-template.csv',HEADER+'\nexample,500,65,4,20,256,261\n','text/csv')">{{t('downloadCsv')}}</UButton></div>
    <div class="manager-grid"><label class="field">{{t('chooseNode')}}<select v-model="targetId"><option v-for="n in targetNodes" :key="n.id" :value="n.id">{{n.data.label}}</option></select></label><label class="field">{{t('chooseSample')}}<select v-model.number="sampleIndex"><option v-for="(m,i) in measurements" :key="i" :value="i">{{m.label}} · {{m.rps}} RPS</option></select></label></div>
    <div v-if="candidateCalibration" class="lab-summary"><div><span>{{t('cpuMs')}}</span><strong>{{number(candidateCalibration.cpuMs)}}</strong></div><div><span>{{t('serviceMs')}}</span><strong>{{number(candidateCalibration.serviceMs)}}</strong></div><div><span>{{t('baseMb')}}</span><strong>{{number(candidateCalibration.baseMb)}}</strong></div><div><span>{{t('requestMb')}}</span><strong>{{number(candidateCalibration.requestMb)}}</strong></div></div>
    <p v-if="targetNode?.data.config.calibration" class="hint">{{t('calibrationOrigin')}}: {{targetNode.data.config.calibration.sample.label}} · {{targetNode.data.config.calibration.sample.rps}} RPS · {{targetNode.data.config.calibration.appliedAt.slice(0,10)}}</p>
    <UButton :disabled="!candidateCalibration" icon="i-lucide-gauge" @click="applyCalibration">{{t('applyCalibration')}}</UButton>
   </div>
   <div class="lab-panel"><h3>{{t('loadSweep')}}</h3><p class="hint">{{t('sweepHint')}}</p><div class="manager-row"><NumberField v-model="seconds" :label="t('secondsLab')" :min="1" :max="30"/><UButton :loading="busy" @click="compute('sweep')">{{t('runSweep')}}</UButton></div>
    <div v-if="points.length" class="sweep-chart"><div class="chart-caption"><span><i style="background:#2dd4bf"/>{{t('completed')}}</span><span><i style="background:#f87171"/>{{t('failed')}}</span><span><i style="background:#a78bfa"/>{{t('offered')}}</span></div><svg viewBox="0 0 500 168" role="img" :aria-label="t('loadSweep')"><path d="M20 12 V140 H490" stroke="currentColor" opacity=".2" fill="none"/><g v-for="(point,i) in points" :key="point.factor"><rect :x="47+i*92" :y="140-118*point.result.offered/sweepMax" width="42" :height="118*point.result.offered/sweepMax" fill="#a78bfa" opacity=".22" rx="3"/><rect :x="47+i*92" :y="140-118*point.result.completed/sweepMax" width="19" :height="118*point.result.completed/sweepMax" fill="#2dd4bf" rx="2"/><rect :x="70+i*92" :y="140-118*point.result.failed/sweepMax" width="19" :height="118*point.result.failed/sweepMax" fill="#f87171" rx="2"/><text :x="68+i*92" y="157" text-anchor="middle" fill="currentColor" font-size="10">{{point.factor}}×</text></g></svg></div>
    <div v-if="points.length" class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>{{t('users')}}</th><th>{{t('offered')}}</th><th>{{t('completed')}}</th><th>{{t('failed')}}</th><th>{{t('latency')}} (ms)</th><th>{{t('backlog')}}</th></tr></thead><tbody><tr v-for="p in points" :key="p.factor"><th>{{p.factor}}× · {{number(p.users)}}</th><td>{{number(p.result.offered)}}</td><td class="good">{{number(p.result.completed)}}</td><td class="bad">{{number(p.result.failed)}}</td><td>{{number(p.result.latency)}}</td><td>{{number(p.result.peakQueue)}}</td></tr></tbody></table></div>
   </div>
   <div class="lab-panel"><h3>{{t('observedReport')}}</h3><p class="hint">{{t('observedHint')}}</p><label class="field">{{t('import')}}<input type="file" accept=".json,application/json" @change="importFile($event,'report')"/></label>
    <template v-if="observed"><div class="lab-summary"><div><span>{{t('observedRps')}}</span><strong>{{number(observed.requests/observed.durationSeconds)}}</strong></div><div><span>{{t('observedSuccess')}}</span><strong>{{number(observed.success/observed.durationSeconds)}}</strong></div><div><span>{{t('observedMean')}}</span><strong>{{observed.meanMs===null?'—':number(observed.meanMs)+' ms'}}</strong></div><div><span>{{t('observedP95')}}</span><strong>{{observed.p95Ms===null?'—':number(observed.p95Ms)+' ms'}}</strong></div></div><div class="lab-evidence"><span>{{t('observedCount')}} <b>{{observed.success}} / {{observed.requests}}</b></span><span v-for="(count,code) in observed.statuses" :key="code">{{code}} <b>{{count}}</b></span></div><div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th></th><th>{{t('theoretical')}}</th><th>{{t('observedReport')}}</th></tr></thead><tbody><tr><th>{{t('completed')}} RPS</th><td>{{number(baselineModel.completed)}}</td><td>{{number(observed.success/observed.durationSeconds)}}</td></tr><tr><th>{{t('latency')}} (ms)</th><td>{{number(baselineModel.latencyMs)}}</td><td>{{observed.meanMs===null?'—':number(observed.meanMs)}}</td></tr></tbody></table></div><p class="hint">{{t('observedComparisonHint')}}</p></template>
   </div>
  </section>
  <section v-else-if="tab==='costs'" class="manager-section">
   <p class="hint">{{t('costHint')}}</p>
   <div class="cost-grid"><NumberField v-for="field in costFields" :key="field.key" v-model="costs[field.key]" :label="t(field.label)" :max="field.max" :step="field.step"/></div>
   <div class="lab-cost-total"><div><span>{{t('monthCost')}}</span><strong>{{usd(costEstimate.total)}}</strong></div><div v-if="costs.budget>0" :class="costEstimate.overBudget?'bad':'good'">{{t(costEstimate.overBudget?'overBudget':'withinBudget')}} · {{usd(costs.budget)}}</div><UButton color="neutral" variant="outline" @click="saveCosts">{{t('save')}}</UButton></div>
   <div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>{{t('node')}}</th><th>vCPU</th><th>RAM (MiB)</th><th>CPU</th><th>RAM</th><th>USD</th></tr></thead><tbody><tr v-for="n in costEstimate.nodes" :key="n.id"><th>{{n.label}}</th><td>{{n.cores}}</td><td>{{n.memoryMb}}</td><td>{{usd(n.compute)}}</td><td>{{usd(n.ram)}}</td><td>{{usd(n.total)}}</td></tr><tr><th>{{t('transferCost')}}</th><td colspan="4"></td><td>{{usd(costEstimate.transfer)}}</td></tr></tbody></table></div>
   <div class="lab-panel"><p class="hint">{{t('exportDraftHint')}}</p><div class="manager-row"><UButton icon="i-lucide-download" @click="download('archforge-infrastructure.json',infrastructure(costModel))">{{t('exportPlan')}}</UButton><UButton color="neutral" variant="outline" icon="i-lucide-download" @click="download('compose.draft.json',composeDraft(costModel))">{{t('exportCompose')}}</UButton></div></div>
  </section>
  <section v-else class="manager-section">
   <p class="hint">{{t('templateHint')}}</p>
   <div class="manager-grid"><label class="field">{{t('chooseNode')}}<select v-model="targetId"><option v-for="n in targetNodes" :key="n.id" :value="n.id">{{n.data.label}}</option></select></label><label class="field">{{t('templateName')}}<input v-model.trim="templateName" maxlength="120"/></label></div>
   <UButton :disabled="!templateName||!targetNode" icon="i-lucide-plus" @click="saveTemplate">{{t('saveTemplate')}}</UButton>
   <div v-for="item in draft.templates??[]" :key="item.id" class="version-row"><span><strong>{{item.name}}</strong><small>{{item.technology}} · {{t(item.kind)}}</small></span><UButton size="sm" variant="outline" @click="insertTemplate(item.id)">{{t('insertTemplate')}}</UButton><UButton color="error" variant="ghost" icon="i-lucide-trash-2" :aria-label="t('remove')" @click="deleteTemplate(item.id)"/></div>
  </section>
 </div>
</dialog>
</template>
