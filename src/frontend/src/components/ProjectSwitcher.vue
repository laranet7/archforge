<script setup lang="ts">
import {computed,inject,nextTick,onBeforeUnmount,onMounted,ref,useId} from 'vue'
import {MAX_PROJECTS,type Project} from '../domain/workspace'
import {translationKey} from './context'
const props=defineProps<{projects:Project[];activeId:string;connected:boolean;dirty:boolean}>()
const emit=defineEmits<{select:[string];create:[];home:[]}>()
const t=inject(translationKey)!,root=ref<HTMLElement|null>(null),trigger=ref<HTMLButtonElement|null>(null),search=ref<HTMLInputElement|null>(null)
const open=ref(false),query=ref(''),panelId=useId()
const active=computed(()=>props.projects.find(p=>p.id===props.activeId))
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
const filtered=computed(()=>props.projects.filter(p=>normalize(p.name).includes(normalize(query.value))))
function close(restoreFocus=false){open.value=false;if(restoreFocus)void nextTick(()=>trigger.value?.focus())}
function toggle(){if(open.value){close();return}query.value='';open.value=true;void nextTick(()=>search.value?.focus())}
function outside(event:PointerEvent){if(open.value&&event.target instanceof Node&&!root.value?.contains(event.target))close()}
function keydown(event:KeyboardEvent){
 if(event.key==='Escape'&&open.value){event.preventDefault();event.stopPropagation();close(true)}
 if(event.key==='ArrowDown'&&event.target===search.value){event.preventDefault();root.value?.querySelector<HTMLButtonElement>('.project-switch-option')?.focus()}
}
function choose(id:string){close(true);emit('select',id)}
onMounted(()=>document.addEventListener('pointerdown',outside))
onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside))
</script>
<template>
 <div ref="root" class="project-switcher" @keydown="keydown">
  <button ref="trigger" class="project-switch-trigger" :aria-label="t('switchProject')" :aria-expanded="open" :aria-controls="panelId" @click="toggle">
   <UIcon name="i-lucide-folder-open" class="switch-folder"/>
   <span class="switch-name" :title="active?.name">{{active?.name??t('selectProject')}}</span>
   <UIcon name="i-lucide-chevron-down" class="switch-chevron" :class="{expanded:open}"/>
  </button>
  <span class="pill switch-connection">{{t(connected?'connected':'local')}}</span>
  <span v-if="dirty" class="switch-dirty" role="status" :title="t('unsavedSwitchHint')"><UIcon name="i-lucide-circle-alert"/> <span>{{t('unsavedChanges')}}</span></span>
  <div v-if="open" :id="panelId" class="project-switch-menu" :aria-label="t('switchProject')">
   <div class="project-switch-search"><UIcon name="i-lucide-search"/><input ref="search" v-model="query" :aria-label="t('searchProjects')" :placeholder="t('searchProjects')"/></div>
   <div class="project-switch-list">
    <button v-for="p in filtered" :key="p.id" class="project-switch-option" :class="{current:p.id===activeId}" :aria-current="p.id===activeId?'true':undefined" @click="choose(p.id)">
     <UIcon name="i-lucide-folder"/><span><strong>{{p.name}}</strong><small>{{p.scenarios.length}} {{t('scenarios')}}</small></span><UIcon v-if="p.id===activeId" name="i-lucide-check" class="switch-check"/>
    </button>
    <p v-if="!filtered.length" class="switch-empty">{{t('noMatchingProjects')}}</p>
   </div>
   <div class="project-switch-footer">
    <button :disabled="projects.length>=MAX_PROJECTS" @click="close();emit('create')"><UIcon name="i-lucide-plus"/>{{t('newProject')}}</button>
    <button @click="close();emit('home')"><UIcon name="i-lucide-layout-grid"/>{{t('myProjects')}}</button>
   </div>
  </div>
 </div>
</template>
