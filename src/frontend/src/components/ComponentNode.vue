<script setup lang="ts">
import {computed,inject} from 'vue'
import {Handle, Position, type NodeProps} from '@vue-flow/core'
import type {FlowNode} from '../domain/model'
import {entry} from '../domain/model'
import {liveKey,translationKey,visualKey,requestVisualKey,runtimeControlsKey} from './context'
const props=defineProps<NodeProps<FlowNode['data']>>()
const live=inject(liveKey)!,t=inject(translationKey)!,visual=inject(visualKey)!
const request=inject(requestVisualKey),requestEnabled=computed(()=>!!request?.value.enabled),activity=computed(()=>request?.value.nodes.get(props.id))
const runtime=inject(runtimeControlsKey),offline=computed(()=>!!runtime?.value.nodes.has(props.id))
const cat=computed(()=>entry(props.data.kind)),m=computed(()=>live.value.node[props.id])
const n=(v:number)=>Number.isFinite(v)?Math.round(v).toLocaleString():'∞'
</script>
<template>
  <div class="component-node" :class="[m?.health??'idle',{selected,'fault-active':!!m?.faultIds.length,'trace-focused':visual.traceId&&visual.traceNodes.has(id),'trace-dim':visual.traceId&&!visual.traceNodes.has(id)&&!visual.impactNodes.has(id),'impact-focused':visual.impactNodes.has(id),'runtime-offline':offline,'request-processing':!!activity?.processing&&!offline,'request-waiting':!!activity?.waiting}]" :style="{'--node-accent':cat.color}">
    <Handle v-if="data.kind!=='source'" type="target" :position="Position.Left"/>
    <div class="node-head">
      <div class="node-icon"><UIcon :name="cat.icon"/></div><div class="node-text"><strong>{{data.label}}</strong><small>{{data.technology}}</small></div>
      <button v-if="runtime?.active" type="button" class="runtime-power nodrag nopan" :class="{off:offline}" :disabled="!runtime.canToggle" :aria-label="t(offline?'interventionOn':'interventionOff')+' '+data.label" :title="t(offline?'interventionOn':'interventionOff')" @pointerdown.stop @click.stop="runtime.toggle('node',id)"><UIcon :name="offline?'i-lucide-power-off':'i-lucide-power'"/></button><span v-else class="status-dot" :title="offline?t('interventionOff'):t(m?.health??'idle')"/>
    </div>
    <div v-if="m" class="node-rate"><span>{{t('incoming')}}</span><strong>{{n(m?.incoming??0)}} <small>RPS</small></strong></div>
    <div v-if="m&&!['source','sink'].includes(data.kind)" class="node-usage"><div><span>CPU</span><span>{{n(m?.cpu??0)}}%</span></div><div class="meter"><i :style="{width:Math.min(100,m?.cpu??0)+'%'}"/></div></div>
    <div v-else-if="m" class="node-usage"><span>{{t('processed')}} · {{n(m?.processed??0)}} RPS</span></div>
    <div v-if="offline" class="node-fault"><UIcon name="i-lucide-power-off"/> {{t('runtimeOffline')}}</div><div v-else-if="requestEnabled" class="node-usage"><span v-if="activity?.processing">{{activity.processing}} {{t('requestProcessing')}}</span><span v-if="activity?.waiting"> · {{activity.waiting}} {{t('requestWaiting')}}</span><span v-if="!activity">{{t('requestIdle')}}</span></div><div v-else-if="!m" class="node-usage"><span>{{t('draftStatus')}}</span></div>
    <div v-if="m?.faultIds.length" class="node-fault"><UIcon name="i-lucide-alert-triangle"/> {{t('faultActive')}}</div>
    <div v-if="m?.breakerPhase" class="node-breaker" :class="'breaker-'+m.breakerPhase">{{t('breakerState')}} · {{t(m.breakerPhase)}}</div>
    <div v-if="m&&m.replicationDemand>0" class="node-extra">{{t('replayApplied')}} · {{n(m.replicationApplied)}}</div>
    <div v-if="m&&m.activeConnections>0" class="node-extra">{{t('activeConnections')}} · {{n(m.activeConnections)}}</div>
    <div v-if="m&&m.dropped>0" class="node-codes"><span v-for="code in ([401,404,429,503] as const).filter(c=>m?.status[c])" :key="code" :class="'http-'+code">{{code}} {{n(m.status[code])}}</span></div>
    <Handle v-if="data.kind!=='sink' " type="source" :position="Position.Right"/>
  </div>
</template>
