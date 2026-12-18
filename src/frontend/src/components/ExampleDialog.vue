<script setup lang="ts">
import {computed,inject,onMounted,ref,nextTick} from 'vue'
import {examples,exampleGroups,exampleGroupLabels,templateModel,type ExampleGroup} from '../domain/examples'
import TemplatePreview from './TemplatePreview.vue'
import ConceptPreview from './ConceptPreview.vue'
import {type ExampleId,type Model} from '../domain/model'
import {translationKey} from './context'
const props=defineProps<{selected?:ExampleId;canReplaceBlank:boolean;informationOnly?:boolean}>()
const emit=defineEmits<{close:[];load:[Model,string]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),active=ref<ExampleId|undefined>(props.selected)
const group=ref<ExampleGroup|'all'>('all'),query=ref(''),scroll=ref<HTMLElement|null>(null),search=ref<HTMLInputElement|null>(null)
const detail=computed(()=>examples.find(e=>e.id===active.value))
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const matching=computed(()=>examples.filter(e=>norm([e.id,t(e.title),t(e.summary),t(exampleGroupLabels[e.group]),t(e.useWhen),...(e.concept??[]).map(t)].join(' ')).includes(norm(query.value))))
const filtered=computed(()=>matching.value.filter(e=>group.value==='all'||e.group===group.value))
const groups=computed(()=>exampleGroups.map(id=>({id,label:t(exampleGroupLabels[id]),count:matching.value.filter(e=>e.group===id).length})))
function browse(id:ExampleGroup|'all'){group.value=id;active.value=undefined;void nextTick(()=>scroll.value?.scrollTo(0,0))}
function inspect(id:ExampleId){active.value=id;void nextTick(()=>{scroll.value?.scrollTo(0,0);document.getElementById('example-detail-title')?.focus()})}
function load(id:ExampleId){const e=examples.find(e=>e.id===id);if(e)emit('load',templateModel(id),t(e.title))}
onMounted(()=>dialog.value?.showModal())
</script>
<template>
<dialog ref="dialog" class="workspace-dialog example-dialog" :class="{'info-only':informationOnly}" aria-labelledby="examples-heading" @cancel.prevent="emit('close')">
 <header class="manager-header library-header">
  <div class="library-title"><span class="library-title-icon"><UIcon name="i-lucide-book-open"/></span><div><h2 id="examples-heading">{{t(informationOnly?'exampleInfo':'templateLibraryTitle')}}</h2><p class="hint">{{t(informationOnly?'exampleInfoHint':'templatesIntro')}}</p></div></div>
  <UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/>
 </header>
 <div class="library-layout" :class="{'detail-only':informationOnly}">
  <aside v-if="!informationOnly" class="library-sidebar">
   <div class="library-search"><UIcon name="i-lucide-search"/><input ref="search" v-model="query" :aria-label="t('templateFind')" :placeholder="t('templateFind')" @input="active=undefined;group='all'"/><button v-if="query" :aria-label="t('templateClearSearch')" @click="query='';search?.focus()"><UIcon name="i-lucide-x"/></button></div>
   <nav class="library-categories" :aria-label="t('templateCategories')">
    <button :class="{active:group==='all'&&!detail}" @click="browse('all')"><UIcon name="i-lucide-layout-grid"/><span>{{t('templateAll')}}</span><small>{{matching.length}}</small></button>
    <button v-for="g in groups" :key="g.id" :class="{active:detail?detail.group===g.id:group===g.id}" @click="browse(g.id)"><UIcon name="i-lucide-folder"/><span>{{g.label}}</span><small>{{g.count}}</small></button>
   </nav>
  </aside>
  <div ref="scroll" class="manager-scroll library-main">
   <section v-if="detail" class="example-details">
    <UButton v-if="!informationOnly" color="neutral" variant="ghost" icon="i-lucide-arrow-left" size="sm" @click="browse(group)">{{t('templateBackResults')}}</UButton>
    <div class="library-detail-intro"><span class="library-category">{{t(exampleGroupLabels[detail.group])}}</span><h3 id="example-detail-title" tabindex="-1">{{t(detail.title)}}</h3><p>{{t(detail.summary)}}</p></div>
    <div class="library-topology"><h4>{{t('templateRuntime')}}</h4><div class="example-path"><TemplatePreview :example="detail.id"/></div></div>
    <section v-if="detail.concept&&detail.conceptHint" class="concept-detail">
     <h4>{{t('templateConceptHeading')}}</h4>
     <ConceptPreview :example="detail.id" :parts="detail.concept"/>
     <p>{{t(detail.conceptHint)}}</p><p class="hint">{{t('templateConceptNote')}}</p>
    </section>
    <div class="library-education-grid">
     <section><h4><UIcon name="i-lucide-info"/>{{t('templateWhen')}}</h4><p>{{t(detail.useWhen)}}</p></section>
     <section><h4><UIcon name="i-lucide-workflow"/>{{t('exampleFlowHeading')}}</h4><p>{{t(detail.flow)}}</p></section>
     <section><h4><UIcon name="i-lucide-flask-conical"/>{{t('exampleTryHeading')}}</h4><p>{{t(detail.steps)}}</p></section>
     <section><h4><UIcon name="i-lucide-activity"/>{{t('exampleObserveHeading')}}</h4><p>{{t(detail.observe)}}</p></section>
    </div>
    <section class="template-limits"><h4><UIcon name="i-lucide-alert-triangle"/>{{t('templateLimits')}}</h4><p>{{t(detail.limits)}}</p></section>
   </section>
   <template v-else>
    <div class="library-results"><h3>{{t(group==='all'?'templateAll':exampleGroupLabels[group])}}</h3><span class="muted">{{filtered.length}} {{t('templateCount')}}</span></div>
    <div v-if="!filtered.length" class="library-empty"><UIcon name="i-lucide-search"/><p>{{t('templateNoResults')}}</p><UButton variant="ghost" color="neutral" @click="query='';browse('all')">{{t('templateClearSearch')}}</UButton></div>
    <div v-else class="example-grid">
     <article v-for="e in filtered" :key="e.id" class="example-card">
      <button class="example-card-visual" :aria-label="t(e.title)" @click="inspect(e.id)"><ConceptPreview v-if="e.concept" :example="e.id" :parts="e.concept" compact/><TemplatePreview v-else :example="e.id" compact/><span v-if="e.concept" class="preview-concept-label">{{t('templateConceptLabel')}}</span></button>
      <div class="example-card-body"><span class="library-category">{{t(exampleGroupLabels[e.group])}}</span><h3>{{t(e.title)}}</h3><p>{{t(e.summary)}}</p><div class="example-card-actions"><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-info" @click="inspect(e.id)">{{t('exampleInfo')}}</UButton><UButton size="sm" icon="i-lucide-download" @click="load(e.id)">{{t('importTemplate')}}</UButton></div></div>
     </article>
    </div>
   </template>
  </div>
 </div>
 <footer v-if="!informationOnly" class="library-footer"><p class="hint">{{t(canReplaceBlank?'templateBlankHint':'templateScenarioHint')}}</p><UButton v-if="detail" icon="i-lucide-download" @click="load(detail.id)">{{t('importTemplate')}}</UButton></footer>
</dialog>
</template>
