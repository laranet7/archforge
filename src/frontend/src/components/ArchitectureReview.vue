<script setup lang="ts">
import {computed,inject,onMounted,ref} from 'vue'
import {reviewArchitecture} from '../domain/architecture-review'
import type {Model} from '../domain/model'
import {translationKey} from './context'
const props=defineProps<{model:Model}>(),emit=defineEmits<{close:[];inspect:[string]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),findings=computed(()=>reviewArchitecture(props.model))
onMounted(()=>dialog.value?.showModal())
</script>
<template>
<dialog ref="dialog" class="workspace-dialog architecture-review-dialog" aria-labelledby="review-heading" @cancel.prevent="emit('close')">
 <header class="manager-header"><div><h2 id="review-heading">{{t('architectureReview')}}</h2><p class="hint">{{t('reviewIntro')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
 <div class="manager-scroll review-body">
  <section><h3>{{t('reviewFindings')}} <span class="pill">{{findings.length}}</span></h3><p v-if="!findings.length" class="hint">{{t('reviewNoFindings')}}</p><article v-for="f in findings" :key="f.nodeId+f.code" class="review-finding" :class="f.severity"><UIcon :name="f.severity==='warning'?'i-lucide-alert-triangle':'i-lucide-lightbulb'"/><div><strong>{{model.nodes.find(n=>n.id===f.nodeId)?.data.label}}</strong><p>{{t(f.code)}}</p></div><UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-arrow-right" :aria-label="t('inspectComponent')" @click="emit('inspect',f.nodeId)"/></article></section>
  <section class="manager-section"><h3>{{t('hardRulesHeading')}}</h3><ul class="rule-list"><li>{{t('hardRuleSource')}}</li><li>{{t('hardRuleGraph')}}</li><li>{{t('hardRuleRoutes')}}</li><li>{{t('hardRuleSpecial')}}</li><li>{{t('hardRuleDraft')}}</li></ul></section>
  <section><h3>{{t('architecturePatterns')}}</h3><p>{{t('ruleChainExplanation')}}</p><p class="hint">{{t('reviewLimits')}}</p></section>
 </div>
</dialog>
</template>
