<script setup lang="ts">
import {computed,inject,onMounted,ref} from 'vue'
import {defaultJourneys,journeyUsers,plannedRequests,validateJourneys,newJourneyStep,MAX_JOURNEY_PROFILES,MAX_JOURNEY_STEPS,type JourneyProfile} from '../domain/journey-model'
import type {Model} from '../domain/model'
import type {Key} from '../locales/dict'
import {translationKey} from './context'
const props=defineProps<{model:Model;profiles:JourneyProfile[]}>()
const emit=defineEmits<{close:[];apply:[JourneyProfile[]]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null)
const copy=ref<JourneyProfile[]>(JSON.parse(JSON.stringify(props.profiles)))
const active=ref(0),profile=computed(()=>copy.value[active.value])
const issue=computed(()=>validateJourneys(props.model,copy.value))
function preset(){copy.value=defaultJourneys(props.model.workload.endpoints,{explorers:t('journeyExplorers'),cart:t('journeyCartVisitors'),buyers:t('journeyBuyers'),generic:t('journeyMode')});active.value=0}
function addProfile(){if(copy.value.length>=MAX_JOURNEY_PROFILES)return;let i=copy.value.length+1;while(copy.value.some(p=>p.name===t('journeyProfile')+' '+i))i++;copy.value.push({name:t('journeyProfile')+' '+i,users:1,steps:[newJourneyStep(props.model.workload.endpoints[0]?.id??'')]});active.value=copy.value.length-1}
function removeProfile(){if(copy.value.length<=1)return;copy.value.splice(active.value,1);active.value=Math.max(0,active.value-1)}
function move(index:number,direction:number){const steps=profile.value?.steps;if(!steps)return;const target=index+direction;if(target<0||target>=steps.length)return;[steps[index],steps[target]]=[steps[target]!,steps[index]!]}
function scaleUsers(){if(!copy.value.length||copy.value.some(p=>!Number.isInteger(p.users)||p.users<1||p.users>1000))return;const total=journeyUsers(copy.value);const counts=copy.value.map(p=>Math.max(1,Math.floor(p.users/total*1000)));let left=1000-counts.reduce((a,b)=>a+b,0);for(let i=0;left>0;i++,left--)counts[i%counts.length]!++;for(let i=0;left<0;i++)if(counts[i%counts.length]!>1){counts[i%counts.length]!--;left++}copy.value.forEach((p,i)=>p.users=counts[i]!)}
onMounted(()=>dialog.value?.showModal())
</script>
<template>
 <dialog ref="dialog" class="workspace-dialog journey-editor" aria-labelledby="journey-heading" @cancel.prevent="emit('close')">
  <header class="manager-header"><div><h2 id="journey-heading">{{t('journeyConfigure')}}</h2><p class="hint">{{t('journeyConfigureHint')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
  <div class="journey-editor-body">
   <div class="journey-editor-summary"><div><small>{{t('journeyUsers')}}</small><strong>{{journeyUsers(copy)}} / 1000</strong></div><div><small>{{t('journeyPlanned')}}</small><strong>{{plannedRequests(copy)}} / 6000</strong></div><UButton size="xs" color="neutral" variant="outline" icon="i-lucide-rotate-ccw" @click="preset">{{t('journeyDefault')}}</UButton><UButton size="xs" color="neutral" variant="outline" icon="i-lucide-users" @click="scaleUsers">{{t('journeyScale')}}</UButton></div>
   <div class="journey-editor-layout">
    <aside class="journey-profile-list"><button v-for="(p,i) in copy" :key="i" :class="{active:i===active}" @click="active=i"><UIcon name="i-lucide-users"/><span>{{p.name||t('journeyProfile')}}<small>{{p.users}} {{t('journeyUsers')}} · {{p.steps.length}} {{t('journeySteps')}}</small></span></button><UButton size="sm" variant="outline" icon="i-lucide-plus" :disabled="copy.length>=MAX_JOURNEY_PROFILES" @click="addProfile">{{t('journeyAddProfile')}}</UButton></aside>
    <section v-if="profile" class="journey-profile-editor">
     <div class="journey-profile-fields"><label>{{t('journeyProfile')}}<input v-model="profile.name" maxlength="60" :aria-label="t('journeyProfile')"/></label><label>{{t('journeyUsers')}}<input v-model.number="profile.users" type="number" min="1" max="1000" :aria-label="t('journeyUsers')"/></label><UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="copy.length<=1" :aria-label="t('journeyRemoveProfile')" @click="removeProfile"/></div>
     <div class="journey-editor-steps"><article v-for="(step,index) in profile.steps" :key="index" class="journey-editor-step">
      <div class="journey-step-heading"><b class="journey-step-number">{{index+1}}</b><select v-model="step.endpointId" :aria-label="t('traceEndpoint')+' '+(index+1)"><option v-for="ep in model.workload.endpoints" :key="ep.id" :value="ep.id">{{ep.method}} {{ep.path}}</option></select><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-chevron-up" :disabled="index===0" :aria-label="t('journeyMoveUp')" @click="move(index,-1)"/><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-chevron-down" :disabled="index===profile.steps.length-1" :aria-label="t('journeyMoveDown')" @click="move(index,1)"/><UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="profile.steps.length<=1" :aria-label="t('journeyRemoveStep')" @click="profile.steps.splice(index,1)"/></div>
      <div class="journey-step-fields"><label>{{t('journeyAuth')}}<select v-model="step.auth" :aria-label="t('journeyAuth')+' '+(index+1)"><option value="public">{{t('journeyPublic')}}</option><option value="login">{{t('journeyLogin')}}</option><option value="required">{{t('journeyRequired')}}</option></select></label><label>{{t('journeyWait')}}<input v-model.number="step.waitMs" type="number" min="0" max="60000" :aria-label="t('journeyWait')+' '+(index+1)"/></label><label>{{t('journeyRepeats')}}<input v-model.number="step.repeats" type="number" min="1" max="10" :aria-label="t('journeyRepeats')+' '+(index+1)"/></label><label>{{t('journeyOnError')}}<select v-model="step.onError" :aria-label="t('journeyOnError')+' '+(index+1)"><option value="stop">{{t('journeyStop')}}</option><option value="continue">{{t('journeyContinue')}}</option></select></label></div>
     </article></div>
     <UButton size="sm" variant="outline" icon="i-lucide-plus" :disabled="profile.steps.length>=MAX_JOURNEY_STEPS||!model.workload.endpoints.length" @click="profile.steps.push(newJourneyStep(model.workload.endpoints[0]!.id))">{{t('journeyAddStep')}}</UButton>
     <p class="hint">{{t('journeyPolicyHint')}}</p>
    </section>
   </div>
   <p v-if="issue" role="alert" class="request-error">{{t(issue as Key)}}</p>
  </div>
  <footer class="library-footer"><UButton color="neutral" variant="outline" @click="emit('close')">{{t('close')}}</UButton><UButton icon="i-lucide-check" :disabled="!!issue" @click="emit('apply',copy)">{{t('journeyApply')}}</UButton></footer>
 </dialog>
</template>
