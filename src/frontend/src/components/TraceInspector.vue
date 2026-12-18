<script setup lang="ts">
import {computed,inject} from 'vue'
import type {Model} from '../domain/model'
import type {Result,TraceStage,RejectReason} from '../domain/simulation'
import {impact} from '../domain/resilience-labs'
import {trafficColor} from '../domain/simulation'
import {translationKey} from './context'
import type {Key} from '../locales/dict'
const props=defineProps<{model:Model;live:Result;traceId:string;impactTarget:string}>()
const emit=defineEmits<{'update:traceId':[string];'update:impactTarget':[string];inspect:['node'|'edge',string]}>()
const t=inject(translationKey)!
const stages:Record<TraceStage,Key>={arrive:'traceArrive',process:'traceProcess',queue:'traceQueue',edge:'traceEdge',reject:'traceReject',complete:'traceComplete'}
const reasons:Record<RejectReason,Key>={capacity:'reasonCapacity',disabled:'reasonDisabled',nodeFault:'reasonNodeFault',edgeFault:'reasonEdgeFault',auth:'reasonAuth',route:'reasonRoute',quota:'reasonQuota',breakerOpen:'reasonBreakerOpen',breakerProbe:'reasonBreakerProbe',missingDependency:'reasonMissingDependency',replicaUnavailable:'reasonReplicaUnavailable',shardUnavailable:'reasonShardUnavailable'}
const format=(value:number)=>Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value)
const label=(id:string)=>props.model.nodes.find(n=>n.id===id)?.data.label??id
const edgeLabel=(id:string)=>{const e=props.model.edges.find(e=>e.id===id);return e?label(e.source)+' → '+label(e.target):id}
const reach=computed(()=>{if(!props.impactTarget)return null;const [kind,id]=props.impactTarget.split(':');return impact(props.model,kind==='edge'?'edge':'node',id??'',props.live)})
</script>
<template>
 <section class="field-section">
  <h3><UIcon name="i-lucide-activity"/> {{t('flowTrace')}}</h3>
  <label class="field">{{t('traceEndpoint')}}<select :aria-label="t('traceEndpoint')" :value="traceId" @change="emit('update:traceId',($event.target as HTMLSelectElement).value)"><option value="">{{t('traceOff')}}</option><option v-for="ep in model.workload.endpoints" :key="ep.id" :value="ep.id">{{ep.method}} {{ep.path}} · {{ep.client}}</option></select></label><p class="hint">{{t('traceHint')}}</p>
  <div v-if="live.trace&&traceId" class="trace-summary stats-card">
   <div class="stat-head"><span><i class="class-dot" :style="{background:trafficColor(traceId)}"/> {{t('chartSecond')}} {{format(live.trace.startSec)}}</span></div>
   <div class="stat-line"><span>{{t('offered')}}</span><strong>{{format(live.trace.offered)}} RPS</strong></div>
   <div class="stat-line"><span>{{t('completed')}}</span><strong class="good">{{format(live.trace.completed)}} RPS</strong></div>
   <div class="stat-line"><span>{{t('failed')}}</span><strong class="bad">{{format(live.trace.failed)}} RPS</strong></div>
   <div class="stat-line"><span>{{t('backlog')}}</span><strong>{{format(live.trace.backlog)}}</strong></div>
  </div>
  <div v-if="live.trace&&traceId" class="trace-list">
   <p v-if="!live.trace.events.length" class="hint">{{t('traceEmpty')}}</p>
   <button v-for="(event,i) in live.trace.events" :key="i" class="trace-row" :class="'trace-'+event.stage" @click="event.edgeId?emit('inspect','edge',event.edgeId):emit('inspect','node',event.nodeId)">
    <span class="trace-indicator"><UIcon :name="event.stage==='reject'?'i-lucide-alert-triangle':event.stage==='complete'?'i-lucide-check-circle':event.stage==='edge'?'i-lucide-arrow-right':'i-lucide-activity'"/></span>
    <span><strong>{{t(stages[event.stage])}} · {{event.edgeId?edgeLabel(event.edgeId):label(event.nodeId)}}</strong><small v-if="event.reason">{{t(reasons[event.reason])}}</small><small v-else-if="event.latencyMs!==undefined">{{format(event.latencyMs)}} ms</small></span>
    <b>{{format(event.rate)}} <small>RPS</small><small v-if="event.code" :class="'http-'+event.code">{{event.code}}</small></b>
   </button>
   <p v-if="live.trace.truncated" class="hint">{{t('traceTruncated')}}</p>
  </div>
 </section>
 <section class="field-section">
  <h3><UIcon name="i-lucide-workflow"/> {{t('impactAnalysis')}}</h3>
  <label class="field">{{t('impactTarget')}}<select :aria-label="t('impactTarget')" :value="impactTarget" @change="emit('update:impactTarget',($event.target as HTMLSelectElement).value)"><option value="">{{t('impactNone')}}</option><optgroup :label="t('node')"><option v-for="n in model.nodes" :key="n.id" :value="'node:'+n.id">{{n.data.label}}</option></optgroup><optgroup :label="t('edge')"><option v-for="e in model.edges" :key="e.id" :value="'edge:'+e.id">{{edgeLabel(e.id)}}</option></optgroup></select></label>
  <div v-if="reach" class="stats-card">
   <div class="stat-line"><span>{{t('impactUpstream')}}</span><strong>{{reach.upstream.length}}</strong></div>
   <div class="stat-line"><span>{{t('impactDownstream')}}</span><strong>{{reach.downstream.length}}</strong></div>
   <div class="stat-line"><span>{{t('impactObserved')}}</span><strong :class="{bad:reach.observedNodes.length}">{{reach.observedNodes.length}}</strong></div>
   <div class="stat-line"><span>{{t('impact503')}}</span><strong :class="{bad:reach.observed503>0}">{{format(reach.observed503)}} RPS</strong></div>
   <button v-for="id in reach.observedNodes" :key="id" class="impact-link bad" @click="emit('inspect','node',id)">{{label(id)}} · {{format(live.node[id]?.status[503]??0)}} RPS</button>
  </div>
  <p class="hint">{{t('impactHint')}}</p>
 </section>
 <section class="field-section">
  <h3>{{t('faultsNow')}} · {{live.activeFaults.length}}</h3>
  <button v-for="f in live.activeFaults" :key="f.id" class="fault-indicator" @click="emit('update:impactTarget',f.targetType+':'+f.targetId)"><UIcon name="i-lucide-alert-triangle"/><span>{{f.targetType==='node'?label(f.targetId):edgeLabel(f.targetId)}} · {{f.startSec}}–{{f.startSec+f.durationSec}} s</span></button>
  <p v-if="!live.activeFaults.length" class="hint">{{t('none')}}</p>
 </section>
</template>
