<script setup lang="ts">
import {computed,inject,onBeforeUnmount,onMounted,ref} from 'vue'
import NumberField from './NumberField.vue'
import {ingest,uid,type Model} from '../domain/model'
import {cleanFault,validFault,type FaultEvent,type FaultKind} from '../domain/resilience-model'
import {labModel,labs,type LabId,type Experiment} from '../domain/resilience-labs'
import {translationKey} from './context'
import type {Key} from '../locales/dict'
const props=defineProps<{model:Model;initialTab:'library'|'faults'}>()
const emit=defineEmits<{close:[];update:[Model];create:[Model,string];info:[LabId]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),tab=ref(props.initialTab),draft=ref(ingest(props.model)),error=ref(''),notice=ref('')
const schedule=ref<FaultEvent[]>((draft.value.faults??[]).map(cleanFault))
const form=ref<FaultEvent>({id:'',targetType:'node',targetId:draft.value.nodes[0]?.id??'',kind:'outage',startSec:5,durationSec:5,value:100})
const target=computed({get:()=>form.value.targetType+':'+form.value.targetId,set:(v:string)=>{const [type,id]=v.split(':');form.value.targetType=type==='edge'?'edge':'node';form.value.targetId=id??'';form.value.kind='outage';form.value.value=100}})
const faultKinds=computed<FaultKind[]>(()=>form.value.targetType==='node'?['outage','capacity','latency']:['outage','loss','latency'])
const kindKeys:Record<FaultKind,Key>={outage:'faultOutage',capacity:'faultCapacity',latency:'faultLatency',loss:'faultLoss'}
const labKeys:Record<LabId,{title:Key;hint:Key;icon:string}>={failover:{title:'labFailover',hint:'labFailoverHint',icon:'i-lucide-network'},breaker:{title:'labBreaker',hint:'labBreakerHint',icon:'i-lucide-shield-alert'},replicas:{title:'labReplicas',hint:'labReplicasHint',icon:'i-lucide-database-backup'},shards:{title:'labShards',hint:'labShardsHint',icon:'i-lucide-split'}}
const format=(v:number)=>Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(v)
const label=(id:string)=>draft.value.nodes.find(n=>n.id===id)?.data.label??id
const targetLabel=(f:FaultEvent)=>{if(f.targetType==='node')return label(f.targetId);const e=draft.value.edges.find(e=>e.id===f.targetId);return e?label(e.source)+' → '+label(e.target):f.targetId}
const edited=computed(()=>form.value.id!=='')
const seconds=ref(30),result=ref<Experiment|null>(null),busy=ref(false),selectedSecond=ref(0)
const chosen=computed(()=>result.value?.ticks[selectedSecond.value])
const x=(i:number,length:number)=>45+i/Math.max(1,length-1)*670
const maximum=computed(()=>Math.max(1,...(result.value?.ticks.map(t=>Math.max(t.offered,t.completed,t.baseline,t.failed))??[])))
const y=(n:number)=>172-Math.min(n/maximum.value,1)*150
const line=(key:'baseline'|'completed'|'failed')=>(result.value?.ticks??[]).map((tick,i)=>x(i,result.value!.ticks.length)+','+y(tick[key])).join(' ')
const markWidth=computed(()=>result.value?670/Math.max(1,result.value.ticks.length-1):0)
const chartBands=computed(()=>{const ticks=result.value?.ticks??[];return ticks.filter(t=>t.faultIds.length).map(t=>({second:t.second,x:Math.max(45,x(t.second,ticks.length)-markWidth.value/2),width:Math.min(715,x(t.second,ticks.length)+markWidth.value/2)-Math.max(45,x(t.second,ticks.length)-markWidth.value/2)}))})
let worker:Worker|undefined,timeout:ReturnType<typeof setTimeout>|undefined
function cancelWork(){worker?.terminate();worker=undefined;clearTimeout(timeout);busy.value=false}
function invalidate(){cancelWork();result.value=null;error.value='';notice.value=''}
function resetForm(){form.value={id:'',targetType:'node',targetId:draft.value.nodes[0]?.id??'',kind:'outage',startSec:5,durationSec:5,value:100}}
function changeKind(){form.value.value=form.value.kind==='capacity'?50:form.value.kind==='latency'?100:form.value.kind==='loss'?25:100}
function commitFault(){
 const f=cleanFault({...form.value,id:form.value.id||uid(),startSec:Math.floor(form.value.startSec),durationSec:Math.floor(form.value.durationSec)})
 if(!validFault(f)||(!edited.value&&schedule.value.length>=32)){error.value=t('invalidFault');return}
 invalidate();schedule.value=edited.value?schedule.value.map(item=>item.id===f.id?f:item):[...schedule.value,f];resetForm()
}
function editFault(f:FaultEvent){form.value=cleanFault(f)}
function deleteFault(id:string){invalidate();schedule.value=schedule.value.filter(f=>f.id!==id);if(form.value.id===id)resetForm()}
function candidate():Model{return ingest({...draft.value,faults:schedule.value.map(cleanFault)})}
function apply(){try{const next=candidate();emit('update',next);draft.value=next;notice.value=t('faultApplied');error.value=''}catch{error.value=t('invalidFault')}}
function run(){
 cancelWork();result.value=null;error.value='';busy.value=true;selectedSecond.value=0
 try{
  worker=new Worker(new URL('../domain/resilience.worker.ts',import.meta.url),{type:'module'})
  worker.onmessage=e=>{cancelWork();if(e.data.ok)result.value=e.data.result;else error.value=t('trialFailed')}
  worker.onerror=()=>{cancelWork();error.value=t('trialFailed')}
  worker.postMessage({model:candidate(),seconds:seconds.value});timeout=setTimeout(()=>{cancelWork();error.value=t('trialFailed')},30000)
 }catch{cancelWork();error.value=t('invalidFault')}
}
function openLab(id:LabId){emit('create',labModel(id),t(labKeys[id].title))}
onMounted(()=>dialog.value?.showModal())
onBeforeUnmount(cancelWork)
</script>
<template>
 <dialog ref="dialog" class="workspace-dialog resilience-dialog" @cancel.prevent="emit('close')">
  <header class="manager-header"><div><h2>{{t('resilienceLab')}}</h2><p class="hint">{{draft.title}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
  <div class="manager-tabs lab-tabs"><button :class="{active:tab==='library'}" @click="tab='library'">{{t('labLibrary')}}</button><button :class="{active:tab==='faults'}" @click="tab='faults'">{{t('faultSchedule')}}</button></div>
  <div v-if="error" class="manager-error" role="alert">{{error}}</div><div v-if="notice" class="lab-notice" role="status">{{notice}}</div>
  <div class="manager-scroll lab-scroll">
   <section v-if="tab==='library'" class="manager-section">
    <p class="hint">{{t('labCreateHint')}}</p>
    <div class="lab-library-grid">
     <article v-for="id in labs" :key="id" class="lab-preset">
      <div class="lab-preset-visual" :class="'preset-'+id">
       <template v-if="id==='failover'"><span class="preset-node"><UIcon name="i-lucide-users"/></span><i/><span class="preset-node"><UIcon name="i-lucide-network"/></span><i/><div class="preset-branches"><span class="preset-node bad-node"><UIcon name="i-lucide-server"/></span><span class="preset-node"><UIcon name="i-lucide-server"/></span></div></template>
       <template v-else-if="id==='breaker'"><span class="preset-node"><UIcon name="i-lucide-server"/></span><i/><span class="preset-node bad-node"><UIcon name="i-lucide-shield-alert"/></span><i class="broken"/><span class="preset-node"><UIcon name="i-lucide-database"/></span></template>
       <template v-else><span class="preset-node"><UIcon :name="labKeys[id].icon"/></span><i/><div class="preset-branches"><span class="preset-node"><UIcon name="i-lucide-database"/></span><span class="preset-node" :class="{'bad-node':id==='shards'}"><UIcon name="i-lucide-database"/></span><span class="preset-node"><UIcon name="i-lucide-database"/></span></div></template>
      </div>
      <div class="lab-preset-body"><h3>{{t(labKeys[id].title)}}</h3><p class="hint">{{t(labKeys[id].hint)}}</p><UButton color="neutral" variant="ghost" icon="i-lucide-info" size="sm" @click="emit('info',id)">{{t('exampleInfo')}}</UButton><UButton color="primary" variant="outline" icon="i-lucide-play" size="sm" @click="openLab(id)">{{t('openLabScenario')}}</UButton></div>
     </article>
    </div>
   </section>
   <section v-else class="manager-section">
    <p class="hint">{{t('faultScheduleHint')}}</p>
    <div class="lab-panel">
     <div class="fault-fields">
      <label class="field">{{t('faultTarget')}}<select :aria-label="t('faultTarget')" v-model="target"><optgroup :label="t('node')"><option v-for="n in draft.nodes" :key="n.id" :value="'node:'+n.id">{{n.data.label}}</option></optgroup><optgroup :label="t('edge')"><option v-for="e in draft.edges" :key="e.id" :value="'edge:'+e.id">{{label(e.source)}} → {{label(e.target)}}</option></optgroup></select></label>
      <label class="field">{{t('faultKind')}}<select :aria-label="t('faultKind')" v-model="form.kind" @change="changeKind"><option v-for="k in faultKinds" :key="k" :value="k">{{t(kindKeys[k])}}</option></select></label>
      <NumberField v-model="form.startSec" :label="t('faultStart')" :max="119"/>
      <NumberField v-model="form.durationSec" :label="t('faultDuration')" :min="1" :max="120"/>
      <NumberField v-if="form.kind!=='outage'" v-model="form.value" :label="t(form.kind==='latency'?'faultValueMs':'faultValuePct')" :max="form.kind==='latency'?600000:100" :step="form.kind==='latency'?1:.1"/>
      <UButton :disabled="!edited&&schedule.length>=32" icon="i-lucide-plus" @click="commitFault">{{t(edited?'faultUpdate':'faultAdd')}}</UButton>
     </div>
     <div v-if="!schedule.length" class="manager-empty">{{t('faultEmpty')}}</div>
     <div v-for="f in [...schedule].sort((a,b)=>a.startSec-b.startSec)" :key="f.id" class="version-row fault-row">
      <span><strong>{{targetLabel(f)}} · {{t(kindKeys[f.kind])}}</strong><small>{{f.startSec}}–{{f.startSec+f.durationSec}} s <template v-if="f.kind!=='outage'">· {{format(f.value)}} {{f.kind==='latency'?'ms':'%'}}</template></small></span>
      <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" :aria-label="t('faultEdit')" @click="editFault(f)"/><UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" :aria-label="t('remove')" @click="deleteFault(f.id)"/>
     </div>
     <UButton color="neutral" variant="outline" icon="i-lucide-save" @click="apply">{{t('faultApply')}}</UButton>
    </div>
    <div class="lab-panel experiment-panel">
     <h3>{{t('faultExperiment')}}</h3><p class="hint">{{t('faultExperimentHint')}}</p>
     <div class="manager-row"><NumberField v-model="seconds" :label="t('experimentSeconds')" :min="1" :max="120"/><UButton :loading="busy" icon="i-lucide-play" @click="run">{{t('runExperiment')}}</UButton></div>
     <template v-if="result">
      <div class="lab-summary">
       <div><span>{{t('completedTotal')}} · {{t('noFaultBaseline')}}</span><strong>{{format(result.baselineCompleted)}}</strong></div>
       <div><span>{{t('completedTotal')}} · {{t('faultScenario')}}</span><strong class="good">{{format(result.completed)}}</strong></div>
       <div><span>{{t('additionalFailed')}}</span><strong :class="result.extraFailed>0?'bad':'good'">{{format(result.extraFailed)}}</strong></div>
       <div><span>{{t('completionRatio')}}</span><strong>{{result.availabilityPct===null?'—':format(result.availabilityPct)+'%'}}</strong><small>{{result.baselineAvailabilityPct===null?'—':format(result.baselineAvailabilityPct)+'%'}} {{t('baseline')}}</small></div>
      </div>
      <div class="experiment-chart"><div class="chart-caption"><span><i style="background:#94a3b8"/>{{t('noFaultBaseline')}}</span><span><i style="background:#2dd4bf"/>{{t('completed')}}</span><span><i style="background:#f87171"/>{{t('failed')}}</span><span><i style="background:#f59e0b"/>{{t('faults')}}</span></div>
       <svg viewBox="0 0 740 205" role="img" :aria-label="t('faultExperiment')">
        <g v-for="band in chartBands" :key="band.second"><rect :x="band.x" y="18" :width="band.width" height="154" fill="#f59e0b" opacity=".16"/></g>
        <g v-for="ratio in [0,.5,1]" :key="ratio"><line x1="45" x2="715" :y1="y(maximum*ratio)" :y2="y(maximum*ratio)" stroke="currentColor" opacity=".16"/><text x="39" :y="y(maximum*ratio)+3" fill="currentColor" text-anchor="end" font-size="10">{{format(maximum*ratio)}}</text></g>
        <polyline :points="line('baseline')" stroke="#94a3b8" stroke-width="2" stroke-dasharray="5 4" fill="none"/><polyline :points="line('completed')" stroke="#2dd4bf" stroke-width="3" fill="none"/><polyline :points="line('failed')" stroke="#f87171" stroke-width="2" fill="none"/>
        <line :x1="x(selectedSecond,result.ticks.length)" :x2="x(selectedSecond,result.ticks.length)" y1="18" y2="172" stroke="#a78bfa" stroke-width="1.5"/>
        <circle v-if="chosen" :cx="x(selectedSecond,result.ticks.length)" :cy="y(chosen.completed)" r="4" fill="#2dd4bf"/>
        <text x="45" y="192" fill="currentColor" font-size="10">0 s</text><text x="715" y="192" text-anchor="end" fill="currentColor" font-size="10">{{result.ticks.length-1}} s</text>
       </svg>
       <label class="field">{{t('chartSecond')}} {{selectedSecond}}<input v-model.number="selectedSecond" type="range" min="0" :max="result.ticks.length-1" step="1"/></label>
      </div>
      <div v-if="chosen" class="lab-evidence"><span>{{t('offered')}} <b>{{format(chosen.offered)}} RPS</b></span><span>{{t('completed')}} <b>{{format(chosen.completed)}} RPS</b></span><span>{{t('failed')}} <b>{{format(chosen.failed)}} RPS</b></span><span>{{t('latency')}} <b>{{format(chosen.latency)}} ms</b></span><span>{{t('backlog')}} <b>{{format(chosen.backlog)}}</b></span><span>{{t('faultsNow')}} <b>{{chosen.faultIds.length}}</b></span><span v-for="(phase,id) in chosen.breakerPhases" :key="id">{{label(String(id))}} <b>{{t(phase)}}</b></span></div>
      <div class="stats-card"><div class="stat-line"><span>{{t('recoveryAfter')}}</span><strong>{{result.lastFaultEnd===null?'—':result.recoverySec===null?t('noRecoveryObserved'):result.recoverySec+' s'}}</strong></div><p class="hint">{{t('recoveryHint')}}</p></div>
     </template>
    </div>
   </section>
  </div>
 </dialog>
</template>
