<script setup lang="ts">
import {inject} from 'vue'
import type {RequestLab} from '../domain/use-request-lab'
import {translationKey} from './context'
const props=defineProps<{lab:RequestLab}>()
const emit=defineEmits<{trace:[]}>()
const t=inject(translationKey)!,{report,clock,range,liveActive,liveAwait,playing}=props.lab
const fmt=(n:number)=>Number(n.toFixed(2)).toLocaleString()
</script>
<template>
 <div v-if="report" class="request-playback compact-playback">
  <b>{{fmt(clock)}}<template v-if="!liveActive"> / {{fmt(range.end)}}</template> ms</b>
  <UButton size="xs" color="neutral" variant="ghost" :icon="playing?'i-lucide-pause':'i-lucide-play'" :aria-label="playing?t('pause'):t('requestReplay')" @click="lab.toggle()"/>
  <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-step-forward" :disabled="liveActive&&liveAwait" :title="t('requestStep')" :aria-label="t('requestStep')" @click="lab.step()"/>
  <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-rotate-ccw" :title="t('requestRerun')" :aria-label="t('requestRerun')" @click="lab.rerun()"/>
  <div v-if="liveActive" class="live-timeline"><span>{{t('liveClockHint')}}</span><i/></div>
  <input v-else type="range" :min="range.start" :max="range.end||1" step="any" :value="clock" :aria-label="t('requestTimeline')" @input="lab.stop();lab.seek(Number(($event.target as HTMLInputElement).value))"/>
  <span class="packet-key" :title="t('requestOutbound')"><i style="background:#60a5fa"/><span>{{t('requestOutbound')}}</span></span><span class="packet-key" :title="t('requestReturn')"><i style="background:#34d399"/><span>{{t('requestReturn')}}</span></span><span class="packet-key" :title="t('requestErrors')"><i style="background:#fb7185"/><span>{{t('requestErrors')}}</span></span>
  <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-list-tree" @click="emit('trace')">{{t('requestTrace')}}</UButton>
 </div>
</template>
