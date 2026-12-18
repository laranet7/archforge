<script setup lang="ts">
import {inject} from 'vue'
import type {Intervention} from '../domain/interventions'
import type {Model} from '../domain/model'
import {translationKey} from './context'
const props=defineProps<{rows:readonly Intervention[];model:Model;clock?:number}>()
const t=inject(translationKey)!
function label(row:Intervention){if(row.targetType==='node')return props.model.nodes.find(n=>n.id===row.targetId)?.data.label??row.targetId
 const edge=props.model.edges.find(e=>e.id===row.targetId);return edge?[edge.source,edge.target].map(id=>props.model.nodes.find(n=>n.id===id)?.data.label??id).join(' → '):row.targetId}
</script>
<template><details v-if="rows.length" class="incident-history" open><summary>{{t('incidentHistory')}} ({{rows.length}})</summary><div v-for="(row,i) in [...rows].reverse()" :key="i" class="incident-row" :class="{future:clock!==undefined&&row.atMs>clock}"><UIcon :name="row.offline?'i-lucide-power-off':'i-lucide-power'" :class="row.offline?'bad':'good'"/><div><b>{{label(row)}}</b><small>{{t(row.offline?'interventionOff':'interventionOn')}} · {{Number(row.atMs.toFixed(2)).toLocaleString()}} ms</small><small v-if="row.observed">{{t(row.observed.unit==='requests'?'incidentObserved':'incidentLastTick')}}: <span class="good">{{Number(row.observed.success.toFixed(2)).toLocaleString()}} OK</span> · <span class="bad">{{Number(row.observed.failed.toFixed(2)).toLocaleString()}} {{t('requestErrors')}}</span></small></div></div><p class="hint">{{t('incidentTemporary')}}</p></details></template>
