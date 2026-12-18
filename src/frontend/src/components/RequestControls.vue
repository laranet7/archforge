<script setup lang="ts">
import {computed,inject,ref,watch} from 'vue'
import JourneyEditor from './JourneyEditor.vue'
import {journeyUsers,plannedRequests} from '../domain/journey-model'
import type {RequestLab} from '../domain/use-request-lab'
import type {Model} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{lab:RequestLab;model:Model;speed:number}>()
const emit=defineEmits<{'update:speed':[number];compare:[];trace:[]}>()
const t=inject(translationKey)!
const {mode,settings,report,busy,playing,clock,error,sound,range,eligibility,selected,selectedSession}=props.lab
const collapsed=ref(false),journeyOpen=ref(false)
const profiles=computed(()=>settings.value.journeys??[])
watch(report,value=>{collapsed.value=!!value})
const speeds=[.1,.25,.5,1,2,4] as const
const speedLabel=(value:number)=> String(value).replace('.',t('playbackSpeedDecimal'))+'×'
const fmt=(n:number|null)=>n===null?'—':Number(n.toFixed(2)).toLocaleString()
</script>
<template>
 <div v-if="model.nodes.length" class="request-controls">
  <div class="request-mode-row">
   <div class="request-mode-tabs" role="group" :aria-label="t('requestMode')">
    <button v-for="m in (['continuous','single','burst','journey'] as const)" :key="m" :class="{active:mode===m}" :aria-pressed="mode===m" @click="mode=m"><UIcon :name="m==='continuous'?'i-lucide-activity':m==='single'?'i-lucide-arrow-left-right':m==='journey'?'i-lucide-route':'i-lucide-users'"/>{{t(m==='continuous'?'requestContinuous':m==='single'?'requestSingle':m==='journey'?'journeyMode':'requestBurst')}}</button>
   </div>
   <span v-if="mode!=='continuous'" class="request-mode-help">{{t('requestModelHint')}}</span>
   <div class="request-header-actions">
    <label class="request-speed" :title="t('playbackSpeedHint')">
     <UIcon name="i-lucide-gauge"/><span>{{t('speed')}}</span>
     <select :value="speed" :aria-label="t('speed')" @change="emit('update:speed',Number(($event.target as HTMLSelectElement).value))">
      <option v-for="value in speeds" :key="value" :value="value">{{speedLabel(value)}}{{value===1?' · '+t('playbackSpeedNormal'):value===.1?' · '+t('playbackSpeedVerySlow'):''}}</option>
     </select>
     <UIcon name="i-lucide-chevron-down" class="request-speed-chevron"/>
    </label>
    <template v-if="mode!=='continuous'"><UButton v-if="report" class="request-mobile-only" size="xs" color="neutral" variant="ghost" icon="i-lucide-sliders-horizontal" :aria-expanded="!collapsed" @click="collapsed=!collapsed">{{t('requestParameters')}}</UButton><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-git-compare" @click="emit('compare')">{{t('requestCompare')}}</UButton><UButton size="xs" color="neutral" variant="ghost" :icon="sound?'i-lucide-volume-2':'i-lucide-volume-x'" :aria-pressed="sound" :aria-label="t('requestSound')" :title="t('requestSound')" @click="sound=!sound"/></template></div>
  </div>
  <template v-if="mode!=='continuous'">
   <div class="request-settings" :class="{'mobile-collapsed':collapsed}">
    <label v-if="mode!=='journey'" class="request-endpoint">{{t('traceEndpoint')}}<select v-model="settings.endpointId" :aria-label="t('traceEndpoint')"><option v-for="ep in model.workload.endpoints" :key="ep.id" :value="ep.id">{{ep.method}} {{ep.path}}</option></select></label>
    <label v-if="mode==='burst'">{{t('requestCount')}}<input v-model.number="settings.count" type="number" min="1" max="1000" :aria-label="t('requestCount')"/></label>
    <label v-if="mode==='burst'||mode==='journey'">{{t('requestSpread')}}<input v-model.number="settings.spreadMs" type="number" min="0" max="60000" :aria-label="t('requestSpread')"/></label>
    <div v-if="mode==='journey'" class="journey-configuration"><UButton size="sm" color="neutral" variant="outline" icon="i-lucide-route" @click="lab.stop();journeyOpen=true">{{t('journeyConfigure')}}</UButton><small>{{profiles.length}} {{t('journeyProfiles')}} · {{journeyUsers(profiles)}} {{t('journeyUsers')}} · {{plannedRequests(profiles)}} {{t('journeyPlanned')}}</small></div>
    <label>{{t('requestTimeout')}}<input v-model.number="settings.timeoutMs" type="number" min="1" max="60000" :aria-label="t('requestTimeout')"/></label>
    <label>{{t('requestCache')}}<select v-model="settings.cache" :aria-label="t('requestCache')"><option value="configured">{{t('requestCacheConfigured')}}</option><option value="cold">{{t('requestCacheCold')}}</option><option value="warm">{{t('requestCacheWarm')}}</option></select></label>
    <label class="request-seed">{{t('requestSeed')}}<input v-model.number="settings.seed" type="number" min="0" max="2147483647" :aria-label="t('requestSeed')"/></label>
    <UButton size="sm" :loading="busy" :disabled="!!eligibility||busy" :icon="playing?'i-lucide-pause':'i-lucide-play'" @click="lab.toggle()">{{playing?t('pause'):report?t('requestReplay'):t('requestExecute')}}</UButton>
   </div>
   <p v-if="mode==='journey'" class="request-hint" :class="{'mobile-collapsed':collapsed}">{{t('journeyRunHint')}}</p>
   <p v-if="mode==='burst'" class="request-hint" :class="{'mobile-collapsed':collapsed}">{{settings.spreadMs===0?t('requestSimultaneous'):t('requestSpreadHint')}}</p>
   <p v-if="error||eligibility" role="alert" class="request-error">{{t((error||eligibility) as Key)}}</p>
   <template v-if="report">
    <div v-if="report.metrics.journey" class="journey-result-strip">
     <div><span>{{t('journeyCompleted')}}</span><strong class="good">{{report.metrics.journey.success}} / {{report.metrics.journey.users}}</strong></div>
     <div><span>{{t('journeyFailed')}}</span><strong :class="{bad:report.metrics.journey.failed}">{{report.metrics.journey.failed}}</strong></div>
     <div><span>{{t('journeySkipped')}}</span><strong>{{report.metrics.journey.skipped}}</strong></div>
     <div><span>{{t('journeyP95')}}</span><strong>{{fmt(report.metrics.journey.p95)}} <small>ms</small></strong></div>
    </div>
    <div class="request-results">
     <div><span>{{t('requestSuccess')}}</span><strong>{{report.metrics.success}} / {{report.metrics.total}}</strong></div>
     <div><span>{{t('requestErrors')}}</span><strong :class="{bad:report.metrics.failed}">{{report.metrics.failed}} <small>({{report.metrics.timeouts}} {{t('requestTimeouts')}})</small></strong></div>
     <div><span>p50</span><strong>{{fmt(report.metrics.p50)}}<small> ms</small></strong></div>
     <div><span>p95</span><strong>{{fmt(report.metrics.p95)}}<small> ms</small></strong></div>
     <div><span>p99</span><strong>{{fmt(report.metrics.p99)}}<small> ms</small></strong></div>
     <div><span>{{t('requestThroughput')}}</span><strong>{{fmt(report.metrics.throughput)}}<small> req/s</small></strong></div>
    </div>
    <div class="request-playback">
     <b>{{fmt(clock)}} / {{fmt(range.end)}} ms</b>
     <UButton class="request-mobile-only" size="xs" color="neutral" variant="ghost" :icon="playing?'i-lucide-pause':'i-lucide-play'" :aria-label="playing?t('pause'):t('requestReplay')" @click="lab.toggle()"/>
     <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-step-forward" :title="t('requestStep')" :aria-label="t('requestStep')" @click="lab.step()"/>
     <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-rotate-ccw" :title="t('requestRerun')" :aria-label="t('requestRerun')" @click="lab.rerun()"/>
     <input type="range" :min="range.start" :max="range.end||1" step="any" :value="clock" :aria-label="t('requestTimeline')" @input="lab.stop();lab.seek(Number(($event.target as HTMLInputElement).value))"/>
     <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-list-tree" @click="emit('trace')">{{t('requestTrace')}}</UButton>
    </div>
    <div class="request-legend"><span><i style="background:#60a5fa"/>{{t('requestOutbound')}}</span><span><i style="background:#34d399"/>{{t('requestReturn')}}</span><span><i style="background:#fb7185"/>{{t('requestErrors')}}</span><span><i style="background:#fbbf24"/>{{t('requestBackground')}}</span><small>{{(selected||selectedSession)?t('requestFocusHint'):t('requestSampleHint')}}</small></div>
   </template>
  </template>
  <JourneyEditor v-if="journeyOpen" :model="model" :profiles="profiles" @close="journeyOpen=false" @apply="settings.journeys=$event;journeyOpen=false"/>
 </div>
</template>
