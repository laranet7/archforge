<script setup lang="ts">
import IncidentHistory from './IncidentHistory.vue'
import {computed,inject} from 'vue'
import type {RequestLab} from '../domain/use-request-lab'
import type {Model} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{lab:RequestLab;model:Model}>()
const t=inject(translationKey)!,{report,selected,selectedSession,trace,session,sessionTraces,clock}=props.lab
const labels=computed(()=>new Map(props.model.nodes.map(n=>[n.id,n.data.label])))
const edgeLabels=computed(()=>new Map(props.model.edges.map(e=>[e.id,{source:labels.value.get(e.source)??e.source,target:labels.value.get(e.target)??e.target}])))
const spanLabel=(edgeId:string,reverse:boolean)=>{const e=edgeLabels.value.get(edgeId);return e?reverse?e.target+' → '+e.source:e.source+' → '+e.target:edgeId}
const traceDuration=computed(()=>trace.value?Math.max(1,trace.value.spans.reduce((max,s)=>Math.max(max,s.end),trace.value.end)-trace.value.start):1)
const summaryRelevant=computed(()=>props.model.nodes.some(n=>['cache','cdn','queue'].includes(n.data.kind)))
const fmt=(n:number)=>Number(n.toFixed(2)).toLocaleString()
const statFmt=(n:number|null|undefined)=>n==null?'—':fmt(n)
const stats=computed(()=>report.value?.metrics)
const authenticatedNow=computed(()=>sessionTraces.value.filter(tr=>tr.end<=clock.value).sort((a,b)=>a.end-b.end||a.id-b.id).at(-1)?.authenticatedAfter??false)
const visibleRequests=computed(()=>session.value?sessionTraces.value:report.value?.traces??[])
</script>
<template>
 <section class="request-trace-panel">
  <p v-if="!report" class="request-hint">{{t('requestTraceEmpty')}}</p>
  <template v-else>
   <section class="request-metrics-detail"><h3>{{t('detailsMetrics')}}</h3><div class="stat-line"><span>{{t('requestSuccess')}}</span><strong class="good">{{report.metrics.success}} / {{report.metrics.total}}</strong></div><div class="stat-line"><span>{{t('requestErrors')}}</span><strong :class="{bad:report.metrics.failed}">{{report.metrics.failed}} ({{report.metrics.timeouts}} {{t('requestTimeouts')}})</strong></div><div v-if="report.live" class="stat-line"><span>{{t('pendingRequests')}}</span><strong>{{report.metrics.pending}}</strong></div><div v-for="key in (['p50','p95','p99'] as const)" :key="key" class="stat-line"><span>{{key}}</span><strong>{{statFmt(report.metrics[key])}} ms</strong></div><div class="stat-line"><span>{{t('requestThroughput')}}</span><strong>{{fmt(report.metrics.throughput)}} req/s</strong></div><template v-if="report.metrics.journey"><h3>{{t('journeyMode')}}</h3><div class="stat-line"><span>{{t('journeyCompleted')}}</span><strong>{{report.metrics.journey.success}} / {{report.metrics.journey.users}}</strong></div><div class="stat-line"><span>{{t('journeyFailed')}}</span><strong>{{report.metrics.journey.failed}}</strong></div><div class="stat-line"><span>{{t('journeySkipped')}}</span><strong>{{report.metrics.journey.skipped}}</strong></div><div class="stat-line"><span>{{t('journeyP95')}}</span><strong>{{statFmt(report.metrics.journey.p95)}} ms</strong></div></template></section>
   <IncidentHistory :rows="report.incidents??[]" :model="model" :clock="clock"/>
   <div v-if="report.live&&report.metrics.journey" class="journey-session-summary"><div v-for="p in report.metrics.journey.profiles" :key="p.name" class="stat-line"><span>{{p.name}}</span><strong>{{p.success}} / {{p.users}} <small v-if="p.failed" class="bad">· {{p.failed}} {{t('requestErrors')}}</small></strong></div></div><p v-if="report.live" class="request-hint">{{t('liveTraceHint')}}</p>
   <template v-else>
   <template v-if="report.sessions">
    <label class="request-field">{{t('journeySession')}} <select :value="selectedSession" :aria-label="t('journeySession')" @change="lab.focusSession(Number(($event.target as HTMLSelectElement).value))"><option :value="0">{{t('journeyAllSessions')}}</option><option v-for="u in report.sessions" :key="u.id" :value="u.id">#{{u.id}} · {{u.profile}} · {{u.success?'✓':'✕'}}</option></select></label>
    <div v-if="session" class="journey-session-summary">
     <div class="journey-session-header"><strong>#{{session.id}} · {{session.profile}}</strong><span :class="session.success?'good':'bad'">{{session.success?t('journeyCompleted'):t('journeyFailed')}}</span></div>
     <div class="stat-line"><span>{{t('journeyDuration')}}</span><strong>{{fmt(session.end-session.start)}} ms</strong></div>
     <div class="stat-line"><span>{{t('journeyExecuted')}}</span><strong>{{session.executed}} / {{session.planned}}</strong></div>
     <div class="stat-line"><span>{{t('journeyAuthAtTime')}}</span><strong>{{authenticatedNow?t('journeyYes'):t('journeyNo')}}</strong></div>
     <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-route" block @click="lab.focusSession(session.id)">{{t('journeyFocusSession')}}</UButton>
     <div v-if="!trace" class="journey-session-steps"><button v-for="req in sessionTraces" :key="req.id" :class="{current:clock>=req.start&&clock<=req.end}" @click="lab.focus(req.id)"><b>{{req.step}}.{{req.repetition}} · {{req.endpoint}}</b><small :class="req.code>=400?'bad':'good'">HTTP {{req.code}} · {{fmt(req.end-req.start)}} ms</small></button></div>
     <p v-if="session.skipped" class="hint">{{t('journeySkipped')}}: {{session.skipped}}</p>
    </div>
    <div v-else-if="stats?.journey" class="journey-session-summary"><div v-for="p in stats.journey.profiles" :key="p.name" class="stat-line"><span>{{p.name}}</span><strong>{{p.success}} / {{p.users}}</strong></div></div>
   </template>
   <label class="request-field">{{t('requestTrace')}} <select :value="selected" :aria-label="t('requestTrace')" @change="lab.focus(Number(($event.target as HTMLSelectElement).value))"><option :value="0">{{t('requestAll')}}</option><option v-for="tr in visibleRequests" :key="tr.id" :value="tr.id">#{{tr.id}} · {{tr.code}} · {{fmt(tr.end-tr.start)}} ms</option></select></label>
   <div v-if="summaryRelevant" class="stats-card"><div class="stat-line"><span>{{t('requestCacheHits')}}</span><strong>{{stats?.hits}}</strong></div><div class="stat-line"><span>{{t('requestCacheMisses')}}</span><strong>{{stats?.misses}}</strong></div><div class="stat-line"><span>{{t('requestAccepted')}}</span><strong>{{stats?.accepted}}</strong></div><div class="stat-line"><span>{{t('requestJobsCompleted')}}</span><strong>{{stats?.jobsCompleted}}</strong></div><div class="stat-line"><span>{{t('requestJobsFailed')}}</span><strong>{{stats?.jobsFailed}}</strong></div></div>
   <p v-if="!trace&&!session" class="request-hint">{{t('requestSelectTrace')}}</p>
   <template v-else-if="trace">
    <div class="request-trace-head"><span>#{{trace.id}} · {{trace.endpoint}}</span><strong :class="trace.code>=400?'bad':'good'">HTTP {{trace.code}} · {{fmt(trace.end-trace.start)}} ms</strong><small v-if="trace.sessionId">{{t('journeySession')}} #{{trace.sessionId}} · {{t('journeyAuth')}}: {{t(trace.auth==='login'?'journeyLogin':trace.auth==='required'?'journeyRequired':'journeyPublic')}}</small><small v-if="trace.job">{{t(('requestJob'+trace.job[0]!.toUpperCase()+trace.job.slice(1)) as Key)}}</small></div>
    <div class="request-span-list">
     <button v-for="span in trace.spans" :key="span.id" class="request-span" :class="{current:clock>=span.start&&clock<span.end,background:span.job}" @click="lab.stop();lab.seek(span.start)">
      <span><b>{{t(('requestPhase_'+span.phase) as Key)}}</b><small>{{span.edgeId?spanLabel(span.edgeId,span.phase==='response'):labels.get(span.nodeId??'')}}</small></span><span><b>{{fmt(span.start)}} ms</b><small>{{fmt(span.end-span.start)}} ms <template v-if="span.code"> · {{span.code}}</template></small></span>
      <span class="request-span-bar"><i :class="'phase-'+span.phase" :style="{left:((span.start-trace.start)/traceDuration*100)+'%',width:Math.max(.7,(span.end-span.start)/traceDuration*100)+'%'}"/></span>
     </button>
    </div>
   </template>
   </template>
   <p v-if="!report.live" class="request-hint">{{t('requestMetricsHint')}}</p>
  </template>
 </section>
</template>
