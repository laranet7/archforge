<script setup lang="ts">
import {computed,inject,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue'
import {ingest} from '../domain/model'
import {candidates,type Workspace} from '../domain/workspace'
import {journeyUsers,mapJourneyProfiles,plannedRequests} from '../domain/journey-model'
import type {RequestSettings} from '../domain/request-simulation'
import type {ComparisonResult} from '../domain/use-request-lab'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{workspace:Workspace;settings:RequestSettings}>()
const emit=defineEmits<{close:[]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),options=candidates(props.workspace)
const a=ref(props.workspace.activeScenarioId),b=ref(options.find(x=>x.id!==a.value)?.id??a.value),ep=ref(props.settings.endpointId)
const result=shallowRef<ComparisonResult|null>(null),busy=ref(false),error=ref('')
let worker:Worker|undefined
const journeyMode=props.settings.mode==='journey',origin=options.find(x=>x.id===props.workspace.activeScenarioId)
const baseline=computed(()=>options.find(x=>x.id===a.value)),candidate=computed(()=>options.find(x=>x.id===b.value)),endpoints=computed(()=>baseline.value?.model.workload.endpoints??[])
function baselineChanged(){ep.value=endpoints.value[0]?.id??'';result.value=null}
if(!endpoints.value.some(x=>x.id===ep.value))ep.value=endpoints.value[0]?.id??''
const keys=['success','failed','timeouts','mean','p50','p95','p99','throughput','duration','hits','misses','accepted','jobsCompleted','jobsFailed'] as const
const label:Record<typeof keys[number],Key>={success:'requestSuccess',failed:'requestErrors',timeouts:'requestTimeouts',mean:'requestMean',p50:'requestP50',p95:'requestP95',p99:'requestP99',throughput:'requestThroughput',duration:'requestDuration',hits:'requestCacheHits',misses:'requestCacheMisses',accepted:'requestAccepted',jobsCompleted:'requestJobsCompleted',jobsFailed:'requestJobsFailed'}
const fmt=(x:number|null|undefined)=>x==null?'—':Number(x.toFixed(2)).toLocaleString()
const latencyKeys=['p50','p95','p99'] as const
const latencyMax=computed(()=>Math.max(1,...latencyKeys.flatMap(k=>[result.value?.a[k]??0,result.value?.b[k]??0])))
const improvement=computed(()=>{const a=result.value?.a.p95,b=result.value?.b.p95;return a!=null&&a>0&&b!=null?(a-b)/a*100:null})
const journeyFields=['success','failed','stopped','skipped','authenticated','p50','p95','p99'] as const
const journeyLabel:Record<typeof journeyFields[number],Key>={success:'journeyCompleted',failed:'journeyFailed',stopped:'journeyStopped',skipped:'journeySkipped',authenticated:'journeyAuthenticated',p50:'journeyP50',p95:'journeyP95',p99:'journeyP99'}
const journeyDelta=(k:typeof journeyFields[number])=>{const l=result.value?.a.journey?.[k],r=result.value?.b.journey?.[k];return l==null||r==null?'—':(r-l>0?'+':'')+fmt(r-l)}
const delta=(k:typeof keys[number])=>{const l=result.value?.a[k],r=result.value?.b[k];return l==null||r==null?'—':(r-l>0?'+':'')+fmt(r-l)}
function run(){if(!baseline.value||!candidate.value||(!journeyMode&&!ep.value))return;worker?.terminate();busy.value=true;result.value=null;error.value=''
 const current=new Worker(new URL('../domain/request.worker.ts',import.meta.url),{type:'module'});worker=current
 current.onmessage=e=>{if(worker!==current)return;current.terminate();worker=undefined;busy.value=false;if(e.data.ok)result.value=e.data.result;else error.value=e.data.error}
 current.onerror=()=>{current.terminate();if(worker===current){worker=undefined;busy.value=false;error.value='error'}}
 try{const settings={...JSON.parse(JSON.stringify(props.settings)) as RequestSettings,endpointId:ep.value};if(journeyMode){if(!origin)throw Error('invalidWorkspace');settings.journeys=mapJourneyProfiles(origin.model,baseline.value.model,settings.journeys??[])}current.postMessage({a:ingest(baseline.value.model),b:ingest(candidate.value.model),settings})}catch(e){current.terminate();worker=undefined;busy.value=false;error.value=e instanceof Error?e.message:'error'}
}
onMounted(()=>dialog.value?.showModal());onBeforeUnmount(()=>worker?.terminate())
</script>
<template>
 <dialog ref="dialog" class="workspace-dialog request-comparison" aria-labelledby="request-comparison-title" @cancel.prevent="emit('close')">
  <header class="dialog-head"><div><h2 id="request-comparison-title">{{t('requestCompare')}}</h2><p>{{t(journeyMode?'journeyCompareHint':'requestCompareHint')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
  <div class="request-compare-content">
   <div class="request-compare-fields"><label>{{t('requestBaseline')}}<select v-model="a" :disabled="busy" @change="baselineChanged"><option v-for="x in options" :key="x.id" :value="x.id">{{x.label}}</option></select></label><label>{{t('requestCandidate')}}<select v-model="b" :disabled="busy" @change="result=null"><option v-for="x in options" :key="x.id" :value="x.id">{{x.label}}</option></select></label><label v-if="!journeyMode">{{t('traceEndpoint')}}<select v-model="ep" :disabled="busy" @change="result=null"><option v-for="x in endpoints" :key="x.id" :value="x.id">{{x.method}} {{x.path}}</option></select></label></div>
   <p class="request-hint">{{journeyMode?t('journeyUsers'):t('requestCount')}}: {{journeyMode?journeyUsers(settings.journeys??[]):settings.mode==='single'?1:settings.count}} <template v-if="journeyMode">· {{t('journeyPlanned')}}: {{plannedRequests(settings.journeys??[])}}</template> · {{t('requestSeed')}}: {{settings.seed}} · {{t('requestTimeout')}}: {{settings.timeoutMs}} <template v-if="settings.mode!=='single'"> · {{t('arrivalPattern')}}: {{t(settings.arrival?.pattern==='fixed'?'arrivalFixed':settings.arrival?.pattern==='random'?'arrivalRandom':settings.arrival?.pattern==='simultaneous'?'arrivalSimultaneous':'arrivalUniform')}} <template v-if="settings.arrival?.pattern==='fixed'">({{settings.arrival.batchSize}} / {{settings.arrival.intervalMs}} ms)</template><template v-else-if="settings.arrival?.pattern==='random'">({{settings.arrival.minBatch}}–{{settings.arrival.maxBatch}} / {{settings.arrival.intervalMs}} ms)</template><template v-else-if="!settings.arrival||settings.arrival.pattern==='uniform'">· {{t('requestSpread')}}: {{settings.spreadMs}}</template></template> · {{t('requestCache')}}: {{t(settings.cache==='warm'?'requestCacheWarm':settings.cache==='cold'?'requestCacheCold':'requestCacheConfigured')}}</p>
   <UButton :disabled="busy||(!journeyMode&&!ep)||a===b" :loading="busy" icon="i-lucide-play" @click="run">{{t('requestCompare')}}</UButton>
   <p v-if="a===b" class="request-hint">{{t('requestDifferentScenario')}}</p>
   <p v-if="error" role="alert" class="request-error">{{t(error as Key)}}</p>
   <div v-if="result?.a.journey&&result?.b.journey" class="journey-compare-results"><h3>{{t('journeyComparison')}}</h3><table class="request-compare-table"><thead><tr><th>{{t('requestMetric')}}</th><th>{{t('requestBaseline')}}</th><th>{{t('requestCandidate')}}</th><th>Δ B − A</th></tr></thead><tbody><tr v-for="k in journeyFields" :key="k"><td>{{t(journeyLabel[k])}}</td><td>{{fmt(result.a.journey[k])}}</td><td>{{fmt(result.b.journey[k])}}</td><td>{{journeyDelta(k)}}</td></tr></tbody></table></div>
   <div v-if="result" class="request-compare-chart">
    <div class="request-chart-title"><strong>{{t('requestLatencyComparison')}}</strong><span v-if="improvement!==null" :class="improvement>=0?'good':'bad'">p95 {{improvement>=0?'−':'+'}}{{fmt(Math.abs(improvement))}}%</span></div>
    <div v-for="k in latencyKeys" :key="k" class="request-chart-row"><b>{{k}}</b><div><div class="request-chart-track"><i class="chart-a" :style="{width:((result.a[k]??0)/latencyMax*100)+'%'}"/><span>{{fmt(result.a[k])}} ms</span></div><div class="request-chart-track"><i class="chart-b" :style="{width:((result.b[k]??0)/latencyMax*100)+'%'}"/><span>{{fmt(result.b[k])}} ms</span></div></div></div>
    <div class="request-legend"><span><i style="background:#8b8dfa"/>{{t('requestBaseline')}}</span><span><i style="background:#34d399"/>{{t('requestCandidate')}}</span></div>
   </div>
   <table v-if="result" class="request-compare-table"><thead><tr><th>{{t('requestMetric')}}</th><th>{{t('requestBaseline')}}</th><th>{{t('requestCandidate')}}</th><th>Δ B − A</th></tr></thead><tbody><tr v-for="k in keys" :key="k"><td>{{t(label[k])}}</td><td>{{fmt(result.a[k])}}</td><td>{{fmt(result.b[k])}}</td><td>{{delta(k)}}</td></tr></tbody></table>
   <p class="request-hint">{{t('requestMetricsHint')}}</p>
  </div>
 </dialog>
</template>
