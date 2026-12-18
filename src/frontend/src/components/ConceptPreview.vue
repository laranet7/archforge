<script setup lang="ts">
import {inject} from 'vue'
import type {ExampleId} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
defineProps<{example:ExampleId;parts:Key[];compact?:boolean}>()
const t=inject(translationKey)!
</script>
<template>
 <div class="concept-visual" :class="[example,{compact}]" role="img" :aria-label="parts.map(t).join(' · ')">
  <div v-if="example==='clean'" class="concept-part concept-outer">
   <span>{{t(parts[0]!)}}</span>
   <div class="concept-part concept-middle"><span>{{t(parts[1]!)}}</span>
    <div class="concept-part concept-core">{{t(parts[2]!)}}</div>
   </div>
  </div>
  <div v-else class="concept-layout">
   <div v-for="(part,i) in parts" :key="part" class="concept-part" :class="{'concept-core':example==='hexagonal'&&i===1}">
    <UIcon :name="example==='hexagonal'&&i===1?'i-lucide-box':example==='modularMonolith'?'i-lucide-blocks':'i-lucide-layers'"/>
    <span>{{t(part)}}</span>
   </div>
  </div>
 </div>
</template>
