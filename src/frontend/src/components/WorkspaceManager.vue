<script setup lang="ts">
import {computed,inject,onMounted,onBeforeUnmount,ref} from 'vue'
import {initial,blankModel,ingest} from '../domain/model'
import {activeProject,activeScenario,project,scenario,select,snapshot,restoreVersion,deserialize,candidates,MAX_PROJECTS,MAX_SCENARIOS,MAX_VERSIONS,MAX_BYTES,type Workspace,type Comparison} from '../domain/workspace'
import {translationKey} from './context'
import {confirmationKey} from './confirmation'
const ask=inject(confirmationKey)!
import type {Key} from '../locales/dict'
const props=defineProps<{workspace:Workspace;initialTab:'projects'|'versions'|'compare'}>()
const emit=defineEmits<{apply:[Workspace,boolean];close:[]}>()
const t=inject(translationKey)!
const draft=ref(deserialize(props.workspace)),tab=ref(props.initialTab),modal=ref<HTMLDialogElement|null>(null),problem=ref('')
const currentProject=computed(()=>activeProject(draft.value)),currentScenario=computed(()=>activeScenario(draft.value))
const newProject=ref(''),newScenario=ref(''),versionName=ref(''),projectName=ref(currentProject.value.name),scenarioName=ref(currentScenario.value.name)
const projectMode=ref<'blank'|'template'|'copy'>('blank'),scenarioMode=ref<'blank'|'template'|'copy'>('blank')
const options=computed(()=>candidates(draft.value)),left=ref(currentScenario.value.id),right=ref(options.value.find(o=>o.id!==left.value)?.id??left.value),same=ref(true),seconds=ref(10),result=ref<{a:Comparison;b:Comparison}|null>(null),busy=ref(false)
const importFile=ref<HTMLInputElement|null>(null)
let worker:Worker|undefined
onMounted(()=>modal.value?.showModal())
onBeforeUnmount(()=>worker?.terminate())
function clearComparison(){worker?.terminate();worker=undefined;busy.value=false;result.value=null}
function commit(change:(w:Workspace)=>void,reload=false){problem.value='';try{const next=deserialize(draft.value);change(next);const clean=deserialize(next);draft.value=clean;emit('apply',clean,reload);projectName.value=currentProject.value.name;scenarioName.value=currentScenario.value.name;if(!options.value.some(o=>o.id===left.value))left.value=currentScenario.value.id;if(!options.value.some(o=>o.id===right.value))right.value=options.value.find(o=>o.id!==left.value)?.id??left.value;clearComparison();return true}catch(e){problem.value=e instanceof Error?e.message:'error';return false}}
function openProject(id:string){const p=draft.value.projects.find(p=>p.id===id);if(p&&id!==draft.value.activeProjectId)commit(w=>select(w,id,p.scenarios[0]!.id),true)}
function openScenario(id:string){if(id!==draft.value.activeScenarioId)commit(w=>select(w,w.activeProjectId,id),true)}
function createProject(){if(!newProject.value.trim()||draft.value.projects.length>=MAX_PROJECTS)return;if(commit(w=>{const p=project(newProject.value,projectMode.value==='copy'?activeScenario(w).model:projectMode.value==='template'?initial():blankModel(newProject.value),t('baseline'));w.projects.push(p);select(w,p.id,p.scenarios[0]!.id)},true))newProject.value=''}
function createScenario(){if(!newScenario.value.trim()||currentProject.value.scenarios.length>=MAX_SCENARIOS)return;if(commit(w=>{const s=scenario(newScenario.value,scenarioMode.value==='copy'?activeScenario(w).model:scenarioMode.value==='template'?initial():blankModel(newScenario.value));activeProject(w).scenarios.push(s);select(w,w.activeProjectId,s.id)},true))newScenario.value=''}
function renameProject(){if(projectName.value.trim())commit(w=>{activeProject(w).name=projectName.value.trim()})}
function renameScenario(){if(scenarioName.value.trim())commit(w=>{activeScenario(w).name=scenarioName.value.trim()})}
async function deleteProject(){if(draft.value.projects.length<=1||!await ask({title:t('confirmTitle'),message:t('confirmProjectDelete'),accept:t('remove'),cancel:t('cancelAction'),danger:true}))return;commit(w=>{w.projects=w.projects.filter(p=>p.id!==w.activeProjectId);const p=w.projects[0]!;select(w,p.id,p.scenarios[0]!.id)},true)}
async function deleteScenario(){if(currentProject.value.scenarios.length<=1||!await ask({title:t('confirmTitle'),message:t('confirmScenarioDelete'),accept:t('remove'),cancel:t('cancelAction'),danger:true}))return;commit(w=>{const p=activeProject(w);p.scenarios=p.scenarios.filter(s=>s.id!==w.activeScenarioId);select(w,p.id,p.scenarios[0]!.id)},true)}
function createVersion(){if(!versionName.value.trim()||currentScenario.value.versions.length>=MAX_VERSIONS)return;if(commit(w=>snapshot(activeScenario(w),versionName.value,activeScenario(w).model)))versionName.value=''}
async function restore(id:string){if(await ask({title:t('confirmTitle'),message:t('confirmVersionRestore'),accept:t('confirmAction'),cancel:t('cancelAction'),danger:true}))commit(w=>{const s=activeScenario(w);s.model=restoreVersion(s,id)},true)}
async function removeVersion(id:string){if(await ask({title:t('confirmTitle'),message:t('confirmVersionDelete'),accept:t('remove'),cancel:t('cancelAction'),danger:true}))commit(w=>{const s=activeScenario(w);s.versions=s.versions.filter(v=>v.id!==id)})}
function exportWorkspace(){const blob=new Blob([JSON.stringify(deserialize(draft.value),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='archforge-workspace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function loadWorkspace(e:Event){const input=e.target as HTMLInputElement;try{const f=input.files?.[0];if(!f)return;if(f.size>MAX_BYTES*2)throw Error('workspaceLimit');const replacement=deserialize(JSON.parse(await f.text()));if(!await ask({title:t('confirmTitle'),message:t('confirmWorkspaceImport'),accept:t('confirmAction'),cancel:t('cancelAction'),danger:true}))return;draft.value=replacement;emit('apply',replacement,true);if(!replacement.projects.length){emit('close');return}left.value=replacement.activeScenarioId;right.value=replacement.activeScenarioId;projectName.value=currentProject.value.name;scenarioName.value=currentScenario.value.name;problem.value='';clearComparison()}catch(error){problem.value=error instanceof Error&&['workspaceLimit','invalidWorkspace','invalidDocument'].includes(error.message)?error.message:'invalidWorkspace'}finally{input.value=''}}
function runComparison(){clearComparison();problem.value='';const a=options.value.find(o=>o.id===left.value),b=options.value.find(o=>o.id===right.value);if(!a||!b)return;busy.value=true;try{worker=new Worker(new URL('../domain/comparison.worker.ts',import.meta.url),{type:'module'});worker.onmessage=e=>{busy.value=false;if(e.data.error)problem.value=e.data.error;else result.value=e.data.result;worker?.terminate();worker=undefined};worker.onerror=()=>{busy.value=false;problem.value='error';worker?.terminate();worker=undefined};worker.postMessage({a:ingest(a.model),b:ingest(b.model),seconds:seconds.value,same:same.value})}catch{busy.value=false;problem.value='error'}}
const resultMetrics=computed(()=>result.value?[{label:t('offered'),unit:'RPS',a:result.value.a.offered,b:result.value.b.offered},{label:t('completed'),unit:'RPS',a:result.value.a.completed,b:result.value.b.completed},{label:t('failed'),unit:'RPS',a:result.value.a.failed,b:result.value.b.failed},{label:t('latency'),unit:'ms',a:result.value.a.latency,b:result.value.b.latency},{label:t('peakQueue'),unit:'',a:result.value.a.peakQueue,b:result.value.b.peakQueue},{label:t('activeConnections'),unit:'',a:result.value.a.active,b:result.value.b.active}]:[])
const chartMode=ref<'series'|'failedSeries'>('series')
const ceiling=computed(()=>Math.max(1,...(result.value?.a[chartMode.value]??[]),...(result.value?.b[chartMode.value]??[])))
function line(values:number[]){const points=values.length===1?[values[0]!,values[0]!]:values;return points.map((v,i)=>`${i/Math.max(1,points.length-1)*460+35},${145-v/ceiling.value*115}`).join(' ')}
const fmt=(x:number)=>Number.isFinite(x)?new Intl.NumberFormat(document.documentElement.lang==='es'?'es-CL':'en-US',{maximumFractionDigits:2}).format(Math.abs(x)<.005?0:x):'∞'
</script>
<template>
<dialog ref="modal" class="workspace-dialog" aria-labelledby="workspace-heading" @cancel.prevent="emit('close')">
 <div class="manager-header"><div><p class="eyebrow">ArchForge</p><h2 id="workspace-heading">{{t('workspace')}}</h2><p class="hint">{{currentProject.name}} / {{currentScenario.name}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></div>
 <div class="manager-tabs"><button v-for="item in ['projects','versions','compare'] as const" :key="item" :class="{active:tab===item}" @click="tab=item">{{t(item)}}</button></div>
 <div v-if="problem" role="alert" class="manager-error">{{t(problem as Key)===problem?t('error'):t(problem as Key)}}</div>
 <div class="manager-scroll">
  <div v-if="tab==='projects'" class="manager-grid">
   <section class="manager-section"><h3>{{t('projects')}} <span class="pill">{{draft.projects.length}} / {{MAX_PROJECTS}}</span></h3>
    <div class="manager-list"><button v-for="p in draft.projects" :key="p.id" :class="{selected:p.id===draft.activeProjectId}" @click="openProject(p.id)"><UIcon name="i-lucide-folder-open"/><span>{{p.name}}<small>{{p.scenarios.length}} {{t('scenarios')}}</small></span><UIcon v-if="p.id===draft.activeProjectId" name="i-lucide-check-circle"/></button></div>
    <label class="field">{{t('projectName')}}<input v-model.trim="newProject" maxlength="120" @keyup.enter="createProject"/></label>
    <label class="field">{{t('startFrom')}}<select v-model="projectMode"><option value="blank">{{t('startBlank')}}</option><option value="template">{{t('startTemplate')}}</option><option value="copy">{{t('copyActive')}}</option></select></label>
    <UButton color="primary" variant="outline" icon="i-lucide-plus" block :disabled="!newProject||draft.projects.length>=MAX_PROJECTS" @click="createProject">{{t('newProject')}}</UButton>
    <label class="field">{{t('rename')}}<input v-model.trim="projectName" maxlength="120" @keyup.enter="renameProject"/></label><div class="manager-row"><UButton color="neutral" variant="outline" :disabled="!projectName" @click="renameProject">{{t('rename')}}</UButton><UButton color="error" variant="ghost" :disabled="draft.projects.length<=1" @click="deleteProject">{{t('remove')}}</UButton></div>
   </section>
   <section class="manager-section"><h3>{{t('scenarios')}} <span class="pill">{{currentProject.scenarios.length}} / {{MAX_SCENARIOS}}</span></h3>
    <div class="manager-list"><button v-for="s in currentProject.scenarios" :key="s.id" :class="{selected:s.id===draft.activeScenarioId}" @click="openScenario(s.id)"><UIcon name="i-lucide-workflow"/><span>{{s.name}}<small>{{s.model.nodes.length}} {{t('node')}} · {{s.versions.length}} {{t('versions')}}</small></span><UIcon v-if="s.id===draft.activeScenarioId" name="i-lucide-check-circle"/></button></div>
    <label class="field">{{t('scenarioName')}}<input v-model.trim="newScenario" maxlength="120" @keyup.enter="createScenario"/></label>
    <label class="field">{{t('startFrom')}}<select v-model="scenarioMode"><option value="copy">{{t('copyActive')}}</option><option value="blank">{{t('startBlank')}}</option><option value="template">{{t('startTemplate')}}</option></select></label>
    <UButton color="primary" variant="outline" icon="i-lucide-plus" block :disabled="!newScenario||currentProject.scenarios.length>=MAX_SCENARIOS" @click="createScenario">{{t('newScenario')}}</UButton>
    <label class="field">{{t('rename')}}<input v-model.trim="scenarioName" maxlength="120" @keyup.enter="renameScenario"/></label><div class="manager-row"><UButton color="neutral" variant="outline" :disabled="!scenarioName" @click="renameScenario">{{t('rename')}}</UButton><UButton color="error" variant="ghost" :disabled="currentProject.scenarios.length<=1" @click="deleteScenario">{{t('remove')}}</UButton></div>
   </section>
  </div>
  <div v-else-if="tab==='versions'" class="manager-section">
   <h3>{{t('versions')}} · {{currentScenario.name}}</h3><p class="hint">{{t('versionHint')}}</p>
   <div class="manager-row"><label class="field grow">{{t('versionName')}}<input v-model.trim="versionName" maxlength="120" @keyup.enter="createVersion"/></label><UButton color="primary" icon="i-lucide-save" :disabled="!versionName||currentScenario.versions.length>=MAX_VERSIONS" @click="createVersion">{{t('saveVersion')}}</UButton></div>
   <div v-if="!currentScenario.versions.length" class="manager-empty">{{t('noVersions')}}</div>
   <div v-for="v in currentScenario.versions" :key="v.id" class="version-row"><span><strong>{{v.name}}</strong><small>{{new Date(v.createdAt).toLocaleString()}} · {{v.model.nodes.length}} {{t('node')}}</small></span><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-rotate-ccw" @click="restore(v.id)">{{t('restoreVersion')}}</UButton><UButton color="error" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="t('remove')" @click="removeVersion(v.id)"/></div>
  </div>
  <div v-else class="manager-section comparison-section">
   <div class="manager-grid"><label class="field">A · {{t('compareFrom')}}<select v-model="left" @change="clearComparison"><option v-for="o in options" :key="o.id" :value="o.id">{{o.label}}</option></select></label><label class="field">B · {{t('compareTo')}}<select v-model="right" @change="clearComparison"><option v-for="o in options" :key="o.id" :value="o.id">{{o.label}}</option></select></label></div>
   <div class="manager-row comparison-controls"><label class="check"><input type="checkbox" v-model="same" @change="clearComparison"/>{{t('sameWorkload')}}</label><label class="field">{{t('simulationSeconds')}}<input v-model.number="seconds" type="number" min="1" max="60" @change="clearComparison"/></label><UButton color="primary" icon="i-lucide-play" :loading="busy" :disabled="busy||!Number.isFinite(seconds)||seconds<1||seconds>60" @click="runComparison">{{t('compare')}}</UButton></div>
   <p class="hint">{{t('comparisonHint')}}</p>
   <template v-if="result">
    <div class="comparison-chart"><div class="chart-caption"><div class="chart-switch"><button :class="{active:chartMode==='series'}" @click="chartMode='series'">{{t('completed')}}</button><button :class="{active:chartMode==='failedSeries'}" @click="chartMode='failedSeries'">{{t('failed')}}</button></div><span><i style="background:#2dd4bf"/> A <i style="background:#a78bfa"/> B</span></div><svg viewBox="0 0 510 168" role="img" :aria-label="t(chartMode==='series'?'completed':'failed')"><g stroke="var(--line)" stroke-width="1"><path d="M35 30H495M35 87H495M35 145H495"/></g><g fill="var(--muted)" font-size="10"><text x="2" y="34">{{fmt(ceiling)}}</text><text x="15" y="145">0</text><text x="35" y="161">1s</text><text x="466" y="161">{{result.a.seconds}}s</text></g><polyline :points="line(result.a[chartMode])" stroke="#2dd4bf" stroke-width="2" fill="none"/><polyline :points="line(result.b[chartMode])" stroke="#a78bfa" stroke-width="2" stroke-dasharray="6 3" fill="none"/></svg></div>
    <div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>{{t('metric')}}</th><th>A</th><th>B</th><th>Δ B − A</th></tr></thead><tbody><tr v-for="m in resultMetrics" :key="m.label"><th>{{m.label}} <small>{{m.unit}}</small></th><td>{{fmt(m.a)}}</td><td>{{fmt(m.b)}}</td><td :class="{'violet':Math.abs(m.b-m.a)>0.001}">{{m.b-m.a>.005?'+':''}}{{fmt(m.b-m.a)}}</td></tr></tbody></table></div>
    <h3>{{t('statusTotals')}}</h3><div class="comparison-table-wrap"><table class="comparison-table"><thead><tr><th>HTTP</th><th>A</th><th>B</th></tr></thead><tbody><tr v-for="code in [200,401,404,429,503] as const" :key="code"><th>{{code}}</th><td>{{fmt(result.a.status[code])}}</td><td>{{fmt(result.b.status[code])}}</td></tr></tbody></table></div>
   </template>
  </div>
 </div>
 <footer class="manager-footer"><UButton color="neutral" variant="ghost" icon="i-lucide-download" @click="exportWorkspace">{{t('exportWorkspace')}}</UButton><UButton color="neutral" variant="ghost" icon="i-lucide-upload" @click="importFile?.click()">{{t('importWorkspace')}}</UButton><input ref="importFile" type="file" accept=".json,application/json" hidden @change="loadWorkspace"/><span class="bottom-spacer"/><UButton color="primary" @click="emit('close')">{{t('close')}}</UButton></footer>
</dialog>
</template>
