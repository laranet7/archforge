<script setup lang="ts">
import {computed,inject} from 'vue'
import type {RequestLab} from '../domain/use-request-lab'
import type {Model} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{lab:RequestLab;model:Model}>()
const t=inject(translationKey)!,{report,selected,trace,clock}=props.lab
const labels=computed(()=>new Map(props.model.nodes.map(n=>[n.id,n.data.label])))
const edgeLabels=computed(()=>new Map(props.model.edges.map(e=>[e.id,{source:labels.value.get(e.source)??e.source,target:labels.value.get(e.target)??e.target}])))
const spanLabel=(edgeId:string,reverse:boolean)=>{const e=edgeLabels.value.get(edgeId);return e?reverse?e.target+' → '+e.source:e.source+' → '+e.target:edgeId}
const traceDuration=computed(()=>trace.value?Math.max(1,trace.value.spans.reduce((max,s)=>Math.max(max,s.end),trace.value.end)-trace.value.start):1)
const summaryRelevant=computed(()=>props.model.nodes.some(n=>['cache','cdn','queue'].includes(n.data.kind)))
const fmt=(n:number)=>Number(n.toFixed(2)).toLocaleString()
const stats=computed(()=>report.value?.metrics)
</script>
<template>
 <section class="request-trace-panel">
  <p v-if="!report" class="request-hint">{{t('requestTraceEmpty')}}</p>
  <template v-else>
   <label class="request-field">{{t('requestTrace')}} <select :value="selected" :aria-label="t('requestTrace')" @change="lab.focus(Number(($event.target as HTMLSelectElement).value))"><option :value="0">{{t('requestAll')}}</option><option v-for="tr in report.traces" :key="tr.id" :value="tr.id">#{{tr.id}} · {{tr.code}} · {{fmt(tr.end-tr.start)}} ms</option></select></label>
   <div v-if="summaryRelevant" class="stats-card"><div class="stat-line"><span>{{t('requestCacheHits')}}</span><strong>{{stats?.hits}}</strong></div><div class="stat-line"><span>{{t('requestCacheMisses')}}</span><strong>{{stats?.misses}}</strong></div><div class="stat-line"><span>{{t('requestAccepted')}}</span><strong>{{stats?.accepted}}</strong></div><div class="stat-line"><span>{{t('requestJobsCompleted')}}</span><strong>{{stats?.jobsCompleted}}</strong></div><div class="stat-line"><span>{{t('requestJobsFailed')}}</span><strong>{{stats?.jobsFailed}}</strong></div></div>
   <p v-if="!trace" class="request-hint">{{t('requestSelectTrace')}}</p>
   <template v-else>
    <div class="request-trace-head"><span>#{{trace.id}} · {{trace.endpoint}}</span><strong :class="trace.code>=400?'bad':'good'">HTTP {{trace.code}} · {{fmt(trace.end-trace.start)}} ms</strong><small v-if="trace.job">{{t(('requestJob'+trace.job[0]!.toUpperCase()+trace.job.slice(1)) as Key)}}</small></div>
    <div class="request-span-list">
     <button v-for="span in trace.spans" :key="span.id" class="request-span" :class="{current:clock>=span.start&&clock<span.end,background:span.job}" @click="lab.stop();lab.seek(span.start)">
      <span><b>{{t(('requestPhase_'+span.phase) as Key)}}</b><small>{{span.edgeId?spanLabel(span.edgeId,span.phase==='response'):labels.get(span.nodeId??'')}}</small></span><span><b>{{fmt(span.start)}} ms</b><small>{{fmt(span.end-span.start)}} ms <template v-if="span.code"> · {{span.code}}</template></small></span>
      <span class="request-span-bar"><i :class="'phase-'+span.phase" :style="{left:((span.start-trace.start)/traceDuration*100)+'%',width:Math.max(.7,(span.end-span.start)/traceDuration*100)+'%'}"/></span>
     </button>
    </div>
   </template>
   <p class="request-hint">{{t('requestMetricsHint')}}</p>
  </template>
 </section>
</template>
