<script setup lang="ts">
import {computed,inject,ref,nextTick} from 'vue'
import {translationKey} from './context'
import type {Workspace} from '../domain/workspace'
import {MAX_PROJECTS} from '../domain/workspace'
import type {Resources} from '../domain/model'
import NumberField from './NumberField.vue'
const props=defineProps<{workspace:Workspace;connected:boolean;recovery:boolean}>()
const emit=defineEmits<{create:[string,Resources,boolean];open:[string,string];remove:[string];import:[File];load:[]}>()
const t=inject(translationKey)!,name=ref(''),resources=ref<Resources>({cores:4,memoryMb:8192,os:'Linux'}),demo=ref(false),dialog=ref<HTMLDialogElement|null>(null),file=ref<HTMLInputElement|null>(null),nameInput=ref<HTMLInputElement|null>(null),query=ref('')
const filtered=computed(()=>props.workspace.projects.filter(p=>p.name.toLowerCase().includes(query.value.toLowerCase())))
function begin(example=false){demo.value=example;name.value=example?t('exampleProjectName'):'';resources.value={cores:4,memoryMb:8192,os:'Linux'};dialog.value?.showModal();void nextTick(()=>nameInput.value?.focus())}
function create(){if(!name.value.trim()||props.workspace.projects.length>=MAX_PROJECTS)return;emit('create',name.value.trim(),{...resources.value},demo.value);dialog.value?.close()}
function selectFile(e:Event){const input=e.target as HTMLInputElement;if(input.files?.[0])emit('import',input.files[0]);input.value=''}
</script>
<template>
<main class="project-home">
 <section class="home-content">
  <header class="home-heading"><div><h1>{{t('myProjects')}}</h1><p>{{t('homeDescription')}}</p></div><UButton icon="i-lucide-plus" :disabled="workspace.projects.length>=MAX_PROJECTS" @click="begin()">{{t('newProject')}}</UButton></header>
  <p v-if="recovery" class="manager-error" role="alert">{{t('recovery')}}</p>
  <div v-if="workspace.projects.length" class="home-search"><div class="search"><UIcon name="i-lucide-search"/><input v-model="query" :aria-label="t('searchProjects')" :placeholder="t('searchProjects')"/></div><span class="hint">{{workspace.projects.length}} / {{MAX_PROJECTS}}</span></div>
  <div v-if="!workspace.projects.length" class="home-empty">
   <div class="home-diagram" aria-hidden="true"><span><UIcon name="i-lucide-users"/></span><i/><span><UIcon name="i-lucide-server"/></span><i/><span><UIcon name="i-lucide-database"/></span></div>
   <h2>{{t('emptyProjects')}}</h2><p>{{t('emptyProjectsHint')}}</p><UButton icon="i-lucide-plus" @click="begin()">{{t('firstProject')}}</UButton>
  </div>
  <div v-else class="home-grid">
   <article v-for="p in filtered" :key="p.id" class="project-card">
    <button class="project-card-main" @click="emit('open',p.id,p.id===workspace.activeProjectId?workspace.activeScenarioId:p.scenarios[0]!.id)">
     <span class="project-card-visual"><UIcon name="i-lucide-workflow"/><span class="project-mini-dots"><i/><i/><i/></span></span>
     <span class="project-card-info"><strong>{{p.name}}</strong><small>{{p.scenarios.length}} {{t('scenarios')}} · {{p.scenarios.reduce((sum,s)=>sum+s.model.nodes.length,0)}} {{t('componentCount')}}</small></span><UIcon name="i-lucide-arrow-right"/>
    </button>
    <div class="project-card-actions"><UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-trash-2" :aria-label="t('deleteProject')+' '+p.name" @click="emit('remove',p.id)">{{t('remove')}}</UButton></div>
   </article>
   <p v-if="!filtered.length" class="hint">{{t('noMatchingProjects')}}</p>
  </div>
  <section class="home-other"><div><span class="home-option-icon"><UIcon name="i-lucide-flask-conical"/></span><div><h3>{{t('optionalExample')}}</h3><p>{{t('optionalExampleHint')}}</p></div><UButton color="neutral" variant="outline" :disabled="workspace.projects.length>=MAX_PROJECTS" @click="begin(true)">{{t('openExample')}}</UButton></div><div><span class="home-option-icon"><UIcon name="i-lucide-upload"/></span><div><h3>{{t('importWorkspace')}}</h3><p>{{t('importHomeHint')}}</p></div><UButton color="neutral" variant="outline" @click="file?.click()">{{t('import')}}</UButton><input ref="file" type="file" accept=".json,application/json" hidden @change="selectFile"/></div></section>
  <UButton v-if="connected" color="neutral" variant="ghost" icon="i-lucide-download" @click="emit('load')">{{t('loadWorkspace')}}</UButton>
 </section>
 <dialog ref="dialog" class="workspace-dialog create-project-dialog" aria-labelledby="create-project-title">
  <header class="manager-header"><div><h2 id="create-project-title">{{t(demo?'openExample':'newProject')}}</h2><p class="hint">{{t(demo?'optionalExampleHint':'newProjectHint')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="dialog?.close()"/></header>
  <form class="manager-scroll create-project-form" @submit.prevent="create">
   <label class="field">{{t('projectName')}}<input ref="nameInput" v-model.trim="name" required maxlength="120" :placeholder="t('projectNamePlaceholder')"/></label>
   <section class="field-section"><h3>{{t('resources')}}</h3><p class="hint">{{t('baseProfileHint')}}</p><div class="two-fields"><NumberField v-model="resources.cores" :label="t('cores')" :min="1" :max="256"/><NumberField v-model="resources.memoryMb" :label="t('memory')" :min="128" :max="1048576"/></div><label class="field">{{t('os')}}<select v-model="resources.os"><option>Linux</option><option>Windows Server</option><option>Other</option></select></label></section>
   <div class="create-project-actions"><UButton color="neutral" variant="ghost" @click="dialog?.close()">{{t('cancelProject')}}</UButton><UButton type="submit" icon="i-lucide-arrow-right" :disabled="!name.trim()">{{t('createAndOpen')}}</UButton></div>
  </form>
 </dialog>
</main>
</template>
