<script setup lang="ts">
import {computed,inject,ref,nextTick} from 'vue'
import JourneyEditor from './JourneyEditor.vue'
import {journeyUsers,plannedRequests} from '../domain/journey-model'
import type {RequestLab} from '../domain/use-request-lab'
import type {Model} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{lab:RequestLab;model:Model;speed:number}>()
const emit=defineEmits<{'update:speed':[number];compare:[];trace:[]}>()
const t=inject(translationKey)!
const {mode,settings,report,busy,playing,error,sound,eligibility,liveActive,livePaused}=props.lab
const configOpen=ref(false),dialog=ref<HTMLDialogElement|null>(null),journeyOpen=ref(false)
const profiles=computed(()=>settings.value.journeys??[])
const speeds=[.1,.25,.5,1,2,4] as const
const speedLabel=(value:number)=> String(value).replace('.',t('playbackSpeedDecimal'))+'×'
const arrival=computed(()=>settings.value.arrival!)
async function openConfig(){props.lab.stop();configOpen.value=true;await nextTick();dialog.value?.showModal()}
function closeConfig(){dialog.value?.close();configOpen.value=false}
function editJourney(){closeConfig();journeyOpen.value=true}
</script>
<template>
 <div v-if="model.nodes.length" class="request-controls compact-request-controls">
  <div class="request-mode-row">
   <div class="request-mode-tabs" role="group" :aria-label="t('requestMode')">
    <button v-for="m in (['continuous','single','burst','journey'] as const)" :key="m" :class="{active:mode===m}" :aria-pressed="mode===m" :title="t(m==='continuous'?'requestContinuous':m==='single'?'requestSingle':m==='journey'?'journeyMode':'requestBurst')" @click="mode=m"><UIcon :name="m==='continuous'?'i-lucide-activity':m==='single'?'i-lucide-arrow-left-right':m==='journey'?'i-lucide-route':'i-lucide-users'"/>{{t(m==='continuous'?'requestContinuous':m==='single'?'requestSingle':m==='journey'?'journeyMode':'requestBurst')}}</button>
   </div>
   <div class="request-header-actions">
    <label class="request-speed" :title="t('playbackSpeedHint')">
     <UIcon name="i-lucide-gauge"/><select :value="speed" :aria-label="t('speed')" @change="emit('update:speed',Number(($event.target as HTMLSelectElement).value))"><option v-for="value in speeds" :key="value" :value="value">{{speedLabel(value)}}</option></select><UIcon name="i-lucide-chevron-down" class="request-speed-chevron"/>
    </label>
    <template v-if="mode!=='continuous'">
     <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-sliders-horizontal" :disabled="liveActive||busy" @click="openConfig">{{t('requestParameters')}}</UButton>
     <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-git-compare" :aria-label="t('requestCompare')" :title="t('requestCompare')" :disabled="liveActive" @click="emit('compare')"/>
     <UButton size="xs" color="neutral" variant="ghost" :icon="sound?'i-lucide-volume-2':'i-lucide-volume-x'" :aria-pressed="sound" :aria-label="t('requestSound')" :title="t('requestSound')" @click="sound=!sound"/>
     <UButton v-if="!liveActive" size="xs" color="neutral" variant="outline" icon="i-lucide-play" :title="t('recordedHint')" :disabled="!!eligibility||busy" @click="lab.toggle()">{{playing?t('pause'):report?t('requestReplay'):t('requestExecute')}}</UButton>
     <UButton size="xs" :color="liveActive?'warning':'primary'" :loading="busy&&liveActive" :disabled="!!eligibility||busy" :icon="liveActive&&!livePaused?'i-lucide-pause':'i-lucide-radio'" :aria-label="liveActive?(livePaused?t('resumeLive'):t('pause')):t('startLive')" @click="liveActive?lab.toggle():lab.startLive()">{{liveActive?(livePaused?t('resumeLive'):t('pause')):t('startLive')}}</UButton>
    </template>
   </div>
  </div>
  <div v-if="mode!=='continuous'" class="request-compact-summary">
   <span v-if="report?.live" class="live-badge"><i/>{{t('liveProgress')}}</span>
   <div v-if="report?.metrics.journey" class="journey-result-strip"><span>{{t('journeyCompleted')}} <b>{{report.metrics.journey.success}} / {{report.metrics.journey.users}}</b></span></div>
   <div v-if="report" class="request-results"><span>{{t('requestSuccess')}} <b class="good">{{report.metrics.success}} / {{report.metrics.total}}</b></span><span>{{t('requestErrors')}} <b :class="{bad:report.metrics.failed}">{{report.metrics.failed}}</b></span><span v-if="report.live">{{t('pendingRequests')}} <b>{{report.metrics.pending}}</b></span></div>
   <span v-else class="compact-mode-info">{{mode==='journey'?`${journeyUsers(profiles)} ${t('journeyUsers')} · ${plannedRequests(profiles)} ${t('journeyPlanned')}`:mode==='burst'?`${settings.count} ${t('requestCount')}`:model.workload.endpoints.find(e=>e.id===settings.endpointId)?.path}}</span>
   <button v-if="mode==='journey'&&!liveActive" class="compact-link" @click="editJourney">{{t('journeyConfigure')}}</button>
   <button v-if="report" class="compact-link summary-inspector" @click="emit('trace')"><UIcon name="i-lucide-chart-no-axes-combined"/> {{t('detailsMetrics')}}</button>
   <p v-if="error||eligibility" role="alert" class="request-error">{{t((error||eligibility) as Key)}}</p>
  </div>
  <Teleport to="body"><dialog v-if="configOpen" ref="dialog" class="request-parameters-dialog" @cancel.prevent="closeConfig" @click.self="closeConfig">
   <header><div><h2>{{t('requestParameters')}}</h2><p>{{t('requestModelHint')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="closeConfig"/></header>
   <div class="request-settings parameter-grid">
    <label v-if="mode!=='journey'" class="parameter-wide">{{t('traceEndpoint')}}<select v-model="settings.endpointId" :aria-label="t('traceEndpoint')"><option v-for="ep in model.workload.endpoints" :key="ep.id" :value="ep.id">{{ep.method}} {{ep.path}}</option></select></label>
    <label v-if="mode==='burst'">{{t('requestCount')}}<input v-model.number="settings.count" type="number" min="1" max="1000" :aria-label="t('requestCount')"/></label>
    <label v-if="mode==='burst'||mode==='journey'" class="parameter-wide">{{t('arrivalPattern')}}<select v-model="arrival.pattern" :aria-label="t('arrivalPattern')"><option value="uniform">{{t('arrivalUniform')}}</option><option value="simultaneous">{{t('arrivalSimultaneous')}}</option><option value="fixed">{{t('arrivalFixed')}}</option><option value="random">{{t('arrivalRandom')}}</option></select></label>
    <label v-if="mode!=='single'&&arrival.pattern==='uniform'">{{t('requestSpread')}}<input v-model.number="settings.spreadMs" type="number" min="0" max="60000" :aria-label="t('requestSpread')"/></label>
    <label v-if="mode!=='single'&&arrival.pattern==='fixed'">{{t('arrivalBatch')}}<input v-model.number="arrival.batchSize" type="number" min="1" max="1000" :aria-label="t('arrivalBatch')"/></label>
    <template v-if="mode!=='single'&&arrival.pattern==='random'"><label>{{t('arrivalMin')}}<input v-model.number="arrival.minBatch" type="number" min="1" max="1000" :aria-label="t('arrivalMin')"/></label><label>{{t('arrivalMax')}}<input v-model.number="arrival.maxBatch" type="number" min="1" max="1000" :aria-label="t('arrivalMax')"/></label></template>
    <label v-if="mode!=='single'&&['fixed','random'].includes(arrival.pattern)">{{t('arrivalInterval')}}<input v-model.number="arrival.intervalMs" type="number" min="1" max="60000" :aria-label="t('arrivalInterval')"/></label>
    <div v-if="mode==='journey'" class="parameter-wide"><UButton size="sm" color="neutral" variant="outline" icon="i-lucide-route" @click="editJourney">{{t('journeyConfigure')}}</UButton><p class="hint">{{profiles.length}} {{t('journeyProfiles')}} · {{journeyUsers(profiles)}} {{t('journeyUsers')}} · {{plannedRequests(profiles)}} {{t('journeyPlanned')}}</p></div>
    <label>{{t('requestTimeout')}}<input v-model.number="settings.timeoutMs" type="number" min="1" max="60000" :aria-label="t('requestTimeout')"/></label>
    <label>{{t('requestCache')}}<select v-model="settings.cache" :aria-label="t('requestCache')"><option value="configured">{{t('requestCacheConfigured')}}</option><option value="cold">{{t('requestCacheCold')}}</option><option value="warm">{{t('requestCacheWarm')}}</option></select></label>
    <label>{{t('requestSeed')}}<input v-model.number="settings.seed" type="number" min="0" max="2147483647" :aria-label="t('requestSeed')"/></label>
   </div>
   <p class="hint parameter-hint">{{mode==='journey'?t('journeyRunHint'):t('arrivalHint')}}</p><p v-if="eligibility" class="request-error" role="alert">{{t(eligibility as Key)}}</p>
   <footer><UButton color="primary" icon="i-lucide-check" @click="closeConfig">{{t('close')}}</UButton></footer>
  </dialog></Teleport>
  <JourneyEditor v-if="journeyOpen" :model="model" :profiles="profiles" @close="journeyOpen=false" @apply="settings.journeys=$event;journeyOpen=false"/>
 </div>
</template>
