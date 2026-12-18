<script setup lang="ts">
import {computed,inject} from 'vue'
import {getBezierPath, BaseEdge, type EdgeProps} from '@vue-flow/core'
import {trafficColor} from '../domain/simulation'
import {liveKey,playingKey} from './context'
const props=defineProps<EdgeProps>()
const live=inject(liveKey)!,playing=inject(playingKey)!
const geometry=computed(()=>getBezierPath({sourceX:props.sourceX,sourceY:props.sourceY,targetX:props.targetX,targetY:props.targetY,sourcePosition:props.sourcePosition,targetPosition:props.targetPosition}))
const rate=computed(()=>live.value.edge[props.id]??0)
const critical=computed(()=>rate.value>0&&[live.value.node[props.source]?.health,live.value.node[props.target]?.health].includes('critical'))
const active=computed(()=>playing.value&&rate.value>0)
const count=computed(()=>Math.min(9,Math.max(2,Math.ceil(Math.log10(1+rate.value)*2))))
const samples=computed(()=>{const classes=Object.entries(live.value.edgeClasses[props.id]??{}).filter(([,v])=>v>0);if(!classes.length)return Array.from({length:count.value},()=> '#70e3ed');return Array.from({length:count.value},(_,i)=>{let x=(i+.5)/count.value*rate.value;for(const [id,value] of classes){x-=value;if(x<=0)return trafficColor(id)}return trafficColor(classes[classes.length-1]![0])})})
const duration=computed(()=>Math.max(.65,2.5-Math.log10(1+rate.value)*.35))
</script>
<template>
 <BaseEdge :id="id" :path="geometry[0]" :style="{stroke:selected?'#a78bfa':critical?'#f87171':rate>0?'#5c899f':'#626978',strokeWidth:selected||critical?3:2,filter:critical?'drop-shadow(0 0 4px #f87171)':'none'}" />
 <g v-if="active" class="traffic-particles" pointer-events="none">
  <circle v-for="(color,i) in samples" :key="i" r="3.5" :fill="color" class="traffic-dot"><animateMotion :path="geometry[0]" :dur="duration+'s'" :begin="(-i*duration/count)+'s'" repeatCount="indefinite"/></circle>
 </g>
 <g v-if="rate>0" :transform="'translate('+geometry[1]+' '+geometry[2]+')'" pointer-events="none">
  <rect x="-34" y="-10" width="68" height="20" rx="7" class="edge-metric-bg"/>
  <text text-anchor="middle" y="4" class="edge-metric">{{Math.round(rate)}} RPS</text>
 </g>
</template>
