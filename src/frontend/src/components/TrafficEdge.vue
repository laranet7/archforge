<script setup lang="ts">
import {computed,inject} from 'vue'
import {getBezierPath,BaseEdge,EdgeLabelRenderer,type EdgeProps} from '@vue-flow/core'
import {trafficColor} from '../domain/simulation'
import {liveKey,playingKey,visualKey,translationKey,requestVisualKey,runtimeControlsKey} from './context'
const props=defineProps<EdgeProps>()
const live=inject(liveKey)!,playing=inject(playingKey)!,visual=inject(visualKey)!,t=inject(translationKey)!
const request=inject(requestVisualKey),runtime=inject(runtimeControlsKey),offline=computed(()=>!!runtime?.value.edges.has(props.id))
const requestEnabled=computed(()=>!!request?.value.enabled)
const packets=computed(()=>request?.value.edges.get(props.id)??[])
const position=(progress:number)=>{const values=geometry.value[0].match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)?.map(Number)??[];if(values.length!==8)return {x:props.sourceX+(props.targetX-props.sourceX)*progress,y:props.sourceY+(props.targetY-props.sourceY)*progress};const u=1-progress,coord=(i:number)=>u**3*values[i]!+3*u*u*progress*values[i+2]!+3*u*progress*progress*values[i+4]!+progress**3*values[i+6]!;return {x:coord(0),y:coord(1)}}
const geometry=computed(()=>getBezierPath({sourceX:props.sourceX,sourceY:props.sourceY,targetX:props.targetX,targetY:props.targetY,sourcePosition:props.sourcePosition,targetPosition:props.targetPosition}))
const rate=computed(()=>live.value.edge[props.id]??0),loss=computed(()=>live.value.edgeDropped[props.id]??0),faulted=computed(()=>offline.value||!!live.value.edgeFaults[props.id]?.length),replay=computed(()=>live.value.edgeReplayApplied[props.id]??0)
const selectedLoss=computed(()=>visual.value.traceId?live.value.edgeDroppedClasses[props.id]?.[visual.value.traceId]??0:loss.value)
const selectedClassRate=computed(()=>visual.value.traceId?live.value.edgeClasses[props.id]?.[visual.value.traceId]??0:rate.value)
const critical=computed(()=>loss.value>0||faulted.value||(rate.value>0&&[live.value.node[props.source]?.health,live.value.node[props.target]?.health].includes('critical')))
const highlighted=computed(()=>visual.value.traceEdges.has(props.id)||visual.value.impactEdges.has(props.id))
const faded=computed(()=>!!visual.value.traceId&&!highlighted.value&&!critical.value)
const active=computed(()=>!offline.value&&!request?.value.enabled&&playing.value&&selectedClassRate.value>0)
const count=computed(()=>Math.min(10,Math.max(2,Math.ceil(Math.log10(1+selectedClassRate.value)*2))))
const samples=computed(()=>{if(visual.value.traceId)return Array.from({length:count.value},()=>trafficColor(visual.value.traceId));const classes=Object.entries(live.value.edgeClasses[props.id]??{}).filter(([,v])=>v>0);if(!classes.length)return Array.from({length:count.value},()=> '#70e3ed');return Array.from({length:count.value},(_,i)=>{let x=(i+.5)/count.value*rate.value;for(const [id,value] of classes){x-=value;if(x<=0)return trafficColor(id)}return trafficColor(classes[classes.length-1]![0])})})
const duration=computed(()=>Math.max(.2,Math.max(.65,2.5-Math.log10(1+selectedClassRate.value)*.35)/visual.value.speed))
const label=computed(()=>{const data=props.data as {replicaRole?:string;shardIndex?:number}|undefined;return data?.replicaRole?t(data.replicaRole==='primary'?'primaryRole':'readReplicaRole'):data?.shardIndex!==undefined?'#'+data.shardIndex:''})
const stroke=computed(()=>offline.value?'#fb7185':props.selected?'#a78bfa':critical.value?'#fb7185':highlighted.value?visual.value.traceId?trafficColor(visual.value.traceId):'#a78bfa':rate.value>0?'#5c899f':'#626978')
</script>
<template>
 <BaseEdge :id="id" :path="geometry[0]" :style="{stroke,strokeWidth:selected||critical||highlighted?3:2,opacity:faded ? .28 : 1,strokeDasharray:offline||faulted&&rate===0?'6 5':undefined,filter:critical?'drop-shadow(0 0 4px #f87171)':highlighted?'drop-shadow(0 0 4px '+stroke+')':'none'}"/>
 <g v-if="packets.length&&!offline" class="request-particles" pointer-events="none"><circle v-for="packet in packets" :key="packet.id" :cx="position(packet.progress).x" :cy="position(packet.progress).y" r="4" :fill="packet.color" :style="{filter:'drop-shadow(0 0 4px '+packet.color+')'}"/></g>
 <g v-if="active" class="traffic-particles" pointer-events="none">
  <circle v-for="(color,i) in samples" :key="i" r="3.5" :fill="color" class="traffic-dot"><animateMotion :path="geometry[0]" :dur="duration+'s'" :begin="(-i*duration/count)+'s'" repeatCount="indefinite"/></circle>
 </g>
 <g v-if="!requestEnabled&&(rate>0||loss>0||faulted||label||replay>0)" :transform="'translate('+geometry[1]+' '+geometry[2]+')'" pointer-events="none" :opacity="faded ? .35 : 1">
  <rect :x="label?-49:-30" :y="label?-22:-11" :width="label?98:60" :height="(label?33:22)+(selectedLoss>0?13:0)+(replay>0?13:0)" rx="6" class="edge-metric-bg" :style="critical?{stroke:'#f87171'}:{}"/>
  <text v-if="label" text-anchor="middle" y="-10" class="edge-policy-label">{{label}}</text>
  <text text-anchor="middle" y="4" class="edge-metric">{{Math.round(visual.traceId?selectedClassRate:rate)}} RPS</text>
  <text v-if="selectedLoss>0" text-anchor="middle" y="17" class="edge-loss-label">−{{Math.round(selectedLoss)}} RPS</text>
  <text v-if="replay>0" text-anchor="middle" :y="selectedLoss>0?30:17" class="edge-replay-label">↻ {{Math.round(replay)}} ops/s</text>
 </g>
 <EdgeLabelRenderer v-if="runtime?.active||offline"><button v-if="runtime?.active" class="edge-runtime-button nodrag nopan" :class="{off:offline}" :style="{transform:'translate(-50%, -50%) translate('+geometry[1]+'px,'+(geometry[2]-17)+'px)'}" :disabled="!runtime?.canToggle" :aria-label="t(offline?'interventionOn':'interventionOff')+' '+id" :title="t(offline?'interventionOn':'interventionOff')" @pointerdown.stop @click.stop="runtime?.toggle('edge',id)"><UIcon :name="offline?'i-lucide-unplug':'i-lucide-plug'"/></button></EdgeLabelRenderer>
</template>
