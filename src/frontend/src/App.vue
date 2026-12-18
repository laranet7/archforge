<script setup lang="ts">
import {computed,ref,watch,provide,onBeforeUnmount,nextTick,markRaw} from 'vue'
import {VueFlow,useVueFlow,type Connection,type NodeMouseEvent,type EdgeMouseEvent} from '@vue-flow/core'
import {Background} from '@vue-flow/background'
import {Controls} from '@vue-flow/controls'
import ComponentNode from './components/ComponentNode.vue'
import TrafficEdge from './components/TrafficEdge.vue'
import NumberField from './components/NumberField.vue'
import {catalog,initial,ingest,makeNode,makeEdge,uid,validate,entry,type Model,type Kind,type Route,type FlowEdge} from './domain/model'
import {simulate,backlogOf,type Advice} from './domain/simulation'
import {es,en,type Key} from './locales/dict'
import {liveKey,playingKey,translationKey} from './components/context'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'
const key='archforge.flow.v1'
function loadLocal():Model {try{const raw=localStorage.getItem(key);if(raw)return ingest(JSON.parse(raw))}catch{}return initial()}
const model=ref<Model>(loadLocal())
const lang=ref<'es'|'en'>(localStorage.getItem('archforge.lang')==='en'?'en':'es')
const dark=ref(localStorage.getItem('archforge.theme')!=='light')
watch(lang,v=>{localStorage.setItem('archforge.lang',v);document.documentElement.lang=v},{immediate:true})
watch(dark,v=>{document.documentElement.classList.toggle('dark',v);localStorage.setItem('archforge.theme',v?'dark':'light')},{immediate:true})
const t=(k:Key)=> (lang.value==='es'?es:en)[k]??k
const playing=ref(false),live=ref(simulate(model.value)),queue=ref<Record<string,number>>({})
const history=ref<number[]>([]),failedHistory=ref<number[]>([])
const selected=ref<{type:'global'|'node'|'edge';id?:string}>({type:'global'})
const drawer=ref<'none'|'catalog'|'inspector'>('none'),query=ref(''),notification=ref(''),file=ref<HTMLInputElement|null>(null)
const node=computed(()=>selected.value.type==='node'?model.value.nodes.find(n=>n.id===selected.value.id):undefined)
const edge=computed(()=>selected.value.type==='edge'?model.value.edges.find(e=>e.id===selected.value.id):undefined)
const metrics=computed(()=>node.value?live.value.node[node.value.id]:undefined)
const selectedCatalog=computed(()=>node.value?entry(node.value.data.kind):undefined)
const filtered=computed(()=>catalog.filter(c=>[t(c.kind),c.technology].join(' ').toLowerCase().includes(query.value.toLowerCase())))
const {screenToFlowCoordinate,fitView}=useVueFlow({id:'studio'})
const nodeTypes={component:markRaw(ComponentNode)},edgeTypes={traffic:markRaw(TrafficEdge)}
const fmt=(n:number)=>Number.isFinite(n)?new Intl.NumberFormat(lang.value==='es'?'es-CL':'en-US',{maximumFractionDigits:1}).format(n):'∞'
const issue=computed(()=>live.value.issues.length?t(live.value.issues[0] as Key):'')
const adviceKeys:Record<Advice['code'],Key>={scale:'scale',memory:'memoryAdvice',limit:'limitAdvice',queue:'queueAdvice',disabled:'disabledAdvice',cache:'cacheAdvice',disconnected:'disconnected'}
function toast(message:string){notification.value=message;window.setTimeout(()=>{if(notification.value===message)notification.value=''},3500)}
provide(liveKey,live);provide(playingKey,playing);provide(translationKey,t)
let interval:ReturnType<typeof setInterval>|undefined,saveTimer:ReturnType<typeof setTimeout>|undefined
function refresh(advance=false){
 const result=simulate(model.value,advance?queue.value:{})
 live.value=result
 if(result.issues.length){if(playing.value)stop();return}
 if(advance){queue.value=backlogOf(result);history.value=[...history.value.slice(-29),result.completed];failedHistory.value=[...failedHistory.value.slice(-29),result.failed]}
}
function stop(){playing.value=false;if(interval)clearInterval(interval);interval=undefined}
function start(){if(playing.value){stop();return}refresh();if(live.value.issues.length)return;playing.value=true;refresh(true);interval=setInterval(()=>refresh(true),1000)}
function reset(){stop();queue.value={};history.value=[];failedHistory.value=[];refresh()}
function saveLocal(show=false){
 try{localStorage.setItem(key,JSON.stringify(ingest(model.value)));if(show)toast(t('saved'))}catch{if(show)toast(t('error'))}
}
watch(model,()=>{if(!playing.value)refresh();if(saveTimer)clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveLocal(),450)},{deep:true})
onBeforeUnmount(()=>{stop();clearTimeout(saveTimer);saveLocal()})
function selectNode(e:NodeMouseEvent){selected.value={type:'node',id:e.node.id};drawer.value='inspector'}
function selectEdge(e:EdgeMouseEvent){selected.value={type:'edge',id:e.edge.id};drawer.value='inspector'}
function selectGlobal(){selected.value={type:'global'};drawer.value='inspector'}
function add(kind:Kind,position?:{x:number;y:number}){
 if(kind==='source'&&model.value.nodes.some(n=>n.data.kind==='source')){toast(t('oneSource'));return}
 if(model.value.nodes.length>=100){toast(t('documentLimit'));return}
 const p=position??{x:300+(model.value.nodes.length%3)*50,y:320+(model.value.nodes.length%5)*40}
 const n=makeNode(kind,p.x,p.y);n.data.label=t(kind);model.value.nodes.push(n);selected.value={type:'node',id:n.id};drawer.value='inspector'
}
function drag(e:DragEvent,kind:Kind){e.dataTransfer?.setData('application/archforge',kind);if(e.dataTransfer)e.dataTransfer.effectAllowed='copy'}
function drop(e:DragEvent){const kind=e.dataTransfer?.getData('application/archforge') as Kind;if(catalog.some(c=>c.kind===kind)) add(kind,screenToFlowCoordinate({x:e.clientX,y:e.clientY}))}
function connect(c:Connection){if(!c.source||!c.target)return;const e=makeEdge(c.source,c.target);const candidate={...model.value,edges:[...model.value.edges,e]};const errors=validate(candidate);if(errors.length){toast(t(errors[0] as Key));return}model.value.edges.push(e);selected.value={type:'edge',id:e.id}}
function remove(){if(node.value){if(node.value.data.kind==='source'){toast(t('noSourceRemoval'));return}const id=node.value.id;model.value.nodes=model.value.nodes.filter(n=>n.id!==id);model.value.edges=model.value.edges.filter(e=>e.source!==id&&e.target!==id);delete queue.value[id]}else if(edge.value)model.value.edges=model.value.edges.filter(e=>e.id!==selected.value.id);selected.value={type:'global'}}
function addEndpoint(){if(model.value.workload.endpoints.length>=100)return;model.value.workload.endpoints.push({id:uid(),method:'GET',path:'/api/resource',weight:1,calls:1,complexity:1})}
function setRoute(e:FlowEdge,route:Route){const previous=e.data.route;e.data.route=route;const errors=validate(model.value);if(errors.length){e.data.route=previous;toast(t(errors[0] as Key))}}
function replace(m:Model){stop();model.value=ingest(m);selected.value={type:'global'};reset();saveLocal();void nextTick(()=>fitView({padding:.18}))}
function restore(){if(window.confirm(t('confirmReset')))replace(initial())}
function download(){try{const data=JSON.stringify(ingest(model.value),null,2);const a=document.createElement('a');const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.download='archforge-flow.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{toast(t('error'))}}
async function upload(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];try{if(!f)return;if(f.size>2_000_000)throw Error('documentLimit');replace(ingest(JSON.parse(await f.text())));toast(t('loaded'))}catch(err){toast(t((err instanceof Error&&err.message in es?err.message:'invalidDocument') as Key))}finally{input.value=''}}
async function server(method:'GET'|'PUT'){try{const res=await fetch('/api/architecture',{method,headers:method==='PUT'?{'Content-Type':'application/json'}:{},body:method==='PUT'?JSON.stringify(ingest(model.value)):undefined});if(!res.ok)throw Error();if(method==='GET'){replace(ingest(await res.json()));toast(t('loaded'))}else toast(t('serverSaved'))}catch{toast(t('noServer'))}}
function spark(values:number[]){const ceiling=Math.max(1,...values);return values.map((v,i)=>`${i/(Math.max(1,values.length-1))*150},${35-v/ceiling*31}`).join(' ')}
const canRoute=computed(()=>edge.value&&['cache','cdn'].includes(model.value.nodes.find(n=>n.id===edge.value?.source)?.data.kind??''))
const minimap=computed(()=>{const nodes=model.value.nodes;const minX=Math.min(0,...nodes.map(n=>n.position.x)),minY=Math.min(0,...nodes.map(n=>n.position.y));const w=Math.max(1,...nodes.map(n=>n.position.x+195))-minX,h=Math.max(1,...nodes.map(n=>n.position.y+125))-minY;return {nodes,minX,minY,w,h}})
const xy=(id:string)=>model.value.nodes.find(n=>n.id===id)?.position
</script>
<template>
<UApp>
<div class="app-shell">
 <header class="topbar">
  <div class="brand"><span class="brand-mark"><UIcon name="i-lucide-boxes"/></span><strong>ArchForge</strong><span class="brand-divider"/> <span class="muted">{{t('studio')}}</span></div>
  <div class="top-project"><UIcon name="i-lucide-folder-open"/><span>{{model.title}}</span><span class="pill"> {{t('local')}}</span></div>
  <div class="top-actions">
   <UButton :aria-label="t('theme')" color="neutral" variant="ghost" :icon="dark?'i-lucide-sun':'i-lucide-moon'" @click="dark=!dark"/>
   <UButton :aria-label="t('language')" color="neutral" variant="ghost" @click="lang=lang==='es'?'en':'es'">{{lang.toUpperCase()}}</UButton>
   <UButton color="neutral" variant="outline" icon="i-lucide-save" @click="saveLocal(true)">{{t('save')}}</UButton>
   <UButton :color="playing?'warning':'primary'" :icon="playing?'i-lucide-pause':'i-lucide-play'" @click="start">{{playing?t('pause'):t('run')}}</UButton>
  </div>
 </header>
 <div class="workspace">
  <nav class="rail">
   <button class="rail-brand active" :title="t('flow')" @click="drawer='none'"><UIcon name="i-lucide-workflow"/></button>
   <button :title="t('catalog')" @click="drawer=drawer==='catalog'?'none':'catalog'"><UIcon name="i-lucide-blocks"/></button>
   <button :title="t('config')" @click="selectGlobal"><UIcon name="i-lucide-settings-2"/></button>
   <span class="rail-space"/>
   <button :title="t('reset')" @click="reset"><UIcon name="i-lucide-rotate-ccw"/></button>
  </nav>
  <aside class="catalog-panel" :class="{'mobile-open':drawer==='catalog'}">
   <div class="panel-heading"><div><span class="eyebrow">{{t('studio')}}</span><h2>{{t('catalog')}}</h2></div><UButton class="mobile-only" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="drawer='none'"/></div>
   <div class="search"><UIcon name="i-lucide-search"/><input v-model="query" :placeholder="t('search')" :aria-label="t('search')"/></div>
   <p class="hint">{{t('drag')}}</p>
   <button v-for="c in filtered" :key="c.kind" class="catalog-item" draggable="true" :style="{'--node-accent':c.color}" @dragstart="drag($event,c.kind)" @click="add(c.kind)">
    <span class="catalog-icon"><UIcon :name="c.icon"/></span><span class="catalog-name"><strong>{{t(c.kind)}}</strong><small>{{c.technology}}</small></span><UIcon name="i-lucide-plus" class="add-icon"/>
   </button>
   <div class="catalog-footer"><UIcon name="i-lucide-info"/><span>{{t('model')}}</span></div>
  </aside>
  <main class="central">
   <section class="canvas-head">
    <div><div class="crumb">{{t('project')}} / {{t('flow')}}</div><h1>{{model.title}}</h1></div>
    <div class="canvas-actions"><span class="run-status" :class="{running:playing}"><i/>{{playing?t('running'):t('paused')}}</span><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-settings-2" @click="selectGlobal">{{t('config')}}</UButton></div>
   </section>
   <div class="metrics">
    <div><span>{{t('offered')}}</span><strong>{{fmt(live.offered)}}<small> RPS</small></strong></div>
    <div><span>{{t('completed')}}</span><strong class="good">{{fmt(live.completed)}}<small> RPS</small></strong></div>
    <div><span>{{t('failed')}}</span><strong :class="{bad:live.failed>0}">{{fmt(live.failed)}}<small> RPS</small></strong></div>
    <div><span>{{t('latency')}}</span><strong>{{fmt(live.latencyMs)}}<small> ms</small></strong></div>
    <div><span>{{t('backlog')}}</span><strong>{{fmt(live.backlog)}}</strong></div>
   </div>
   <div class="canvas" @dragover.prevent @drop.prevent="drop">
    <VueFlow id="studio" v-model:nodes="model.nodes" v-model:edges="model.edges" :node-types="nodeTypes" :edge-types="edgeTypes" :min-zoom=".15" :max-zoom="2.5" :default-edge-options="{type:'traffic'}" :delete-key-code="null" fit-view-on-init @connect="connect" @node-click="selectNode" @edge-click="selectEdge" @pane-click="selected={type:'global'}">
     <Background :gap="22" :size="1" pattern-color="var(--grid-dot)"/>
     <Controls :show-interactive="false" position="bottom-left"/>
    </VueFlow>
    <div v-if="issue" class="canvas-error" role="alert"><UIcon name="i-lucide-alert-triangle"/>{{issue}}</div>
    <div class="minimap" aria-hidden="true">
     <svg :viewBox="`${minimap.minX-40} ${minimap.minY-40} ${minimap.w+80} ${minimap.h+80}`">
      <line v-for="e in model.edges" :key="e.id" :x1="(xy(e.source)?.x??0)+90" :y1="(xy(e.source)?.y??0)+60" :x2="(xy(e.target)?.x??0)+90" :y2="(xy(e.target)?.y??0)+60" stroke="#70869a" stroke-width="5"/>
      <rect v-for="n in minimap.nodes" :key="n.id" :x="n.position.x" :y="n.position.y" width="195" height="125" rx="12" :fill="entry(n.data.kind).color" fill-opacity=".25" :stroke="entry(n.data.kind).color" stroke-width="3"/>
     </svg>
    </div>
    <div class="canvas-legend"><span><i class="legend-dot"/> {{t('trafficHint')}}</span><span class="muted">{{model.nodes.length}} {{t('node').toLowerCase()}} · {{model.edges.length}} {{t('edge').toLowerCase()}}</span></div>
   </div>
   <footer class="bottom-bar"><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-maximize" @click="fitView({padding:.18})">{{t('fit')}}</UButton><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-rotate-ccw" @click="reset">{{t('reset')}}</UButton><span class="bottom-spacer"/><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-download" @click="download">{{t('export')}}</UButton><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-upload" @click="file?.click()">{{t('import')}}</UButton><input ref="file" type="file" accept=".json,application/json" hidden @change="upload"/></footer>
  </main>
  <aside class="inspector" :class="{'mobile-open':drawer==='inspector'}">
   <div class="panel-heading"><div><span class="eyebrow">{{t('inspector')}}</span><h2>{{node?node.data.label:edge?t('edge'):t('global')}}</h2></div><UButton class="mobile-only" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="drawer='none'"/></div>
   <div class="tab-bar"><button :class="{active:selected.type==='global'}" @click="selectGlobal">{{t('global')}}</button><button :disabled="!node" :class="{active:!!node}">{{t('node')}}</button><button :disabled="!edge" :class="{active:!!edge}">{{t('edge')}}</button></div>
   <div class="inspector-body">
    <template v-if="node">
     <div class="selected-icon" :style="{'--node-accent':selectedCatalog?.color}"><span class="catalog-icon"><UIcon :name="selectedCatalog?.icon"/></span><div><strong>{{node.data.label}}</strong><small>{{node.data.technology}}</small></div></div>
     <div v-if="metrics" class="stats-card" :class="metrics.health">
      <div class="stat-head"><span>{{t('health')}}</span><strong>{{t(metrics.health)}}</strong></div>
      <div class="stat-line"><span>{{t('capacity')}}</span><strong>{{fmt(metrics.capacity)}}</strong></div>
      <div class="stat-line"><span>{{t('processed')}}</span><strong>{{fmt(metrics.processed)}} RPS</strong></div>
      <div class="stat-line"><span>CPU</span><strong>{{fmt(metrics.cpu)}}%</strong></div><div class="meter"><i :style="{width:metrics.cpu+'%'}"/></div>
      <div class="stat-line"><span>{{t('memoryUsed')}}</span><strong>{{fmt(metrics.memoryMb)}} MB</strong></div>
      <div v-if="node.data.kind==='queue'" class="stat-line"><span>{{t('backlog')}}</span><strong>{{fmt(metrics.backlog)}}</strong></div>
     </div>
     <section class="field-section"><h3>{{t('config')}}</h3><label class="field">{{t('name')}}<input v-model.trim="node.data.label" maxlength="120"/></label><label class="field">{{t('technology')}}<input v-model.trim="node.data.technology" maxlength="120"/></label><label class="check"><input type="checkbox" v-model="node.data.config.enabled"/>{{t('enabled')}}</label></section>
     <section v-if="!['source','sink'].includes(node.data.kind)" class="field-section">
      <h3>{{t('resources')}}</h3><label class="check"><input type="checkbox" v-model="node.data.config.inherit"/>{{t('inherit')}}</label>
      <div v-if="node.data.config.inherit" class="effective">{{model.resources.cores}} vCPU · {{model.resources.memoryMb}} MB · {{model.resources.os}}</div>
      <template v-else><NumberField v-model="node.data.config.resources.cores" :label="t('cores')" :min="1" :max="256"/><NumberField v-model="node.data.config.resources.memoryMb" :label="t('memory')" :min="128" :max="1048576"/><label class="field">{{t('os')}}<select v-model="node.data.config.resources.os"><option>Linux</option><option>Windows Server</option><option>Other</option></select></label></template>
      <NumberField v-model="node.data.config.cpuMs" :label="t('cpuMs')" :step=".1" :max="60000"/><NumberField v-model="node.data.config.serviceMs" :label="t('serviceMs')" :step=".1" :max="600000"/><NumberField v-model="node.data.config.baseMb" :label="t('baseMb')" :max="1048576"/><NumberField v-model="node.data.config.requestMb" :label="t('requestMb')" :step=".1" :max="1048576"/><NumberField v-model="node.data.config.limitRps" :label="t('limit')"/>
      <NumberField v-if="['cache','cdn'].includes(node.data.kind)" v-model="node.data.config.hitRate" :label="t('hitRate')" :max="100"/>
      <NumberField v-if="node.data.kind==='queue'" v-model="node.data.config.queueLimit" :label="t('queueLimit')"/>
      <p class="hint">{{t('limitHint')}}</p>
     </section>
     <UButton v-if="node.data.kind!=='source'" block color="error" variant="outline" icon="i-lucide-trash-2" @click="remove">{{t('remove')}}</UButton>
    </template>
    <template v-else-if="edge">
     <section class="field-section"><h3>{{model.nodes.find(n=>n.id===edge?.source)?.data.label}} → {{model.nodes.find(n=>n.id===edge?.target)?.data.label}}</h3><div class="stats-card"><span>{{t('processed')}}</span><strong class="big">{{fmt(live.edge[edge.id]??0)}} RPS</strong></div>
      <NumberField v-model="edge.data.weight" :label="t('weight')" :min=".01" :max="10000" :step=".1"/><NumberField v-model="edge.data.networkMs" :label="t('networkMs')" :max="600000" :step=".1"/>
      <label v-if="canRoute" class="field">{{t('route')}}<select :value="edge.data.route" @change="setRoute(edge,($event.target as HTMLSelectElement).value as Route)"><option value="all">{{t('all')}}</option><option value="hit">{{t('hit')}}</option><option value="miss">{{t('miss')}}</option></select></label><p class="hint">{{t('edgeHint')}}</p>
     </section><UButton color="error" variant="outline" block icon="i-lucide-trash-2" @click="remove">{{t('remove')}}</UButton>
    </template>
    <template v-else>
     <section class="field-section"><h3>{{t('project')}}</h3><label class="field">{{t('title')}}<input v-model.trim="model.title" maxlength="120"/></label></section>
     <section class="field-section"><h3>{{t('workload')}}</h3><NumberField v-model="model.workload.users" :label="t('users')" :max="10000000"/><NumberField v-model="model.workload.interactions" :label="t('interactions')" :max="1000" :step=".1"/><div class="stat-line"><span>{{t('endpoints')}}</span><strong>{{model.workload.endpoints.length}}</strong></div></section>
     <section class="field-section"><h3>{{t('resources')}}</h3><div class="two-fields"><NumberField v-model="model.resources.cores" :label="t('cores')" :min="1" :max="256"/><NumberField v-model="model.resources.memoryMb" :label="t('memory')" :min="128" :max="1048576"/></div><label class="field">{{t('os')}}<select v-model="model.resources.os"><option>Linux</option><option>Windows Server</option><option>Other</option></select></label><p class="hint">{{t('limitHint')}}</p></section>
     <section class="field-section"><h3>{{t('endpoints')}} <span class="pill">{{model.workload.endpoints.length}}</span></h3>
      <details v-for="ep in model.workload.endpoints" :key="ep.id" class="endpoint"><summary><span :class="ep.method==='GET'?'good':'violet'">{{ep.method}}</span><span>{{ep.path}}</span></summary><div class="endpoint-fields"><label class="field">{{t('method')}}<select v-model="ep.method"><option v-for="method in ['GET','POST','PUT','PATCH','DELETE']" :key="method">{{method}}</option></select></label><label class="field">{{t('path')}}<input v-model.trim="ep.path" maxlength="200"/></label><NumberField v-model="ep.weight" :label="t('weight')" :max="10000"/><NumberField v-model="ep.calls" :label="t('calls')" :min="1" :max="1000"/><NumberField v-model="ep.complexity" :label="t('complexity')" :min=".01" :max="1000" :step=".1"/><UButton :disabled="model.workload.endpoints.length===1" color="error" variant="ghost" size="xs" @click="model.workload.endpoints=model.workload.endpoints.filter(e=>e.id!==ep.id)">{{t('removeEndpoint')}}</UButton></div></details>
      <UButton color="neutral" variant="outline" block icon="i-lucide-plus" size="sm" @click="addEndpoint">{{t('addEndpoint')}}</UButton><p class="hint">{{t('endpointsHint')}}</p>
     </section>
    </template>
    <section class="field-section"><h3><UIcon name="i-lucide-activity"/> {{t('live')}}</h3><div class="stats-card history-card"><div class="stat-line"><span>{{t('completed')}}</span><strong class="good">{{fmt(live.completed)}}</strong></div><svg viewBox="0 0 150 36"><path d="M0 35 H150" stroke="currentColor" opacity=".15"/><polyline :points="spark(history)" stroke="#2dd4bf" stroke-width="1.5" fill="none"/><polyline :points="spark(failedHistory)" stroke="#f87171" stroke-width="1.5" fill="none"/></svg></div></section>
    <section class="field-section"><h3><UIcon name="i-lucide-lightbulb"/> {{t('advice')}}</h3><div v-for="a in live.advice" :key="a.nodeId+a.code" class="advice"><UIcon name="i-lucide-alert-triangle"/><div><strong>{{model.nodes.find(n=>n.id===a.nodeId)?.data.label}}</strong><p>{{t(adviceKeys[a.code])}}</p></div></div><p v-if="!live.advice.length&&!issue" class="hint">{{t('none')}}</p></section>
    <div class="server-controls"><UButton size="sm" color="neutral" variant="outline" block @click="server('PUT')">{{t('serverSave')}}</UButton><UButton size="sm" color="neutral" variant="outline" block @click="server('GET')">{{t('load')}}</UButton><UButton size="sm" color="neutral" variant="ghost" block @click="restore">{{t('template')}}</UButton></div>
   </div>
  </aside>
 </div>
 <div v-if="notification" class="toast" role="status">{{notification}}</div>
</div>
</UApp>
</template>
