<script setup lang="ts">
import {computed,inject,onMounted,ref} from 'vue'
import {examples,templateModel} from '../domain/examples'
import TemplatePreview from './TemplatePreview.vue'
import {type ExampleId,type Model} from '../domain/model'
import {translationKey} from './context'
const props=defineProps<{selected?:ExampleId;canReplaceBlank:boolean;informationOnly?:boolean}>()
const emit=defineEmits<{close:[];load:[Model,string]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),active=ref<ExampleId|undefined>(props.selected)
const detail=computed(()=>examples.find(e=>e.id===active.value))
function load(id:ExampleId){const e=examples.find(e=>e.id===id);if(e)emit('load',templateModel(id),t(e.title))}
onMounted(()=>dialog.value?.showModal())
</script>
<template>
<dialog ref="dialog" class="workspace-dialog example-dialog" aria-labelledby="examples-heading" @cancel.prevent="emit('close')">
 <header class="manager-header"><div><h2 id="examples-heading">{{t(detail?'exampleInfo':'architectureTemplates')}}</h2><p class="hint">{{t(detail?'exampleInfoHint':'templatesIntro')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
 <div class="manager-scroll">
  <section v-if="detail" class="example-details">
   <UButton v-if="!informationOnly" color="neutral" variant="ghost" icon="i-lucide-arrow-left" size="sm" @click="active=undefined">{{t('allTemplates')}}</UButton>
   <h3>{{t(detail.title)}}</h3><p>{{t(detail.summary)}}</p>
   <div class="example-path"><TemplatePreview :example="detail.id"/></div>
   <section><h4>{{t('exampleFlowHeading')}}</h4><p>{{t(detail.flow)}}</p></section>
   <section><h4>{{t('exampleTryHeading')}}</h4><p>{{t(detail.steps)}}</p></section>
   <section><h4>{{t('exampleObserveHeading')}}</h4><p>{{t(detail.observe)}}</p></section>
   <p class="hint">{{t('exampleDisclaimer')}}</p>
   <div v-if="!informationOnly" class="example-import"><p class="hint">{{t(canReplaceBlank?'templateBlankHint':'templateScenarioHint')}}</p><UButton icon="i-lucide-download" @click="load(detail.id)">{{t('importTemplate')}}</UButton></div>
  </section>
  <div v-else class="example-grid">
   <article v-for="e in examples" :key="e.id" class="example-card">
    <div class="example-card-visual"><TemplatePreview :example="e.id" compact/></div>
    <div class="example-card-body"><h3>{{t(e.title)}}</h3><p>{{t(e.summary)}}</p><div><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-info" @click="active=e.id">{{t('exampleInfo')}}</UButton><UButton size="sm" icon="i-lucide-download" @click="load(e.id)">{{t('importTemplate')}}</UButton></div></div>
   </article>
  </div>
 </div>
</dialog>
</template>
