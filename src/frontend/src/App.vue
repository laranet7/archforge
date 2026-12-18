<script setup lang="ts">
import {computed,ref,watch,provide,inject,onMounted,onBeforeUnmount,nextTick,markRaw,defineAsyncComponent} from 'vue'
import {VueFlow,useVueFlow,type Connection,SelectionMode,type NodeMouseEvent,type EdgeMouseEvent} from '@vue-flow/core'
import {Background} from '@vue-flow/background'
import ComponentNode from './components/ComponentNode.vue'
import TrafficEdge from './components/TrafficEdge.vue'
import NumberField from './components/NumberField.vue'
import ProjectHome from './components/ProjectHome.vue'
import ProjectSwitcher from './components/ProjectSwitcher.vue'
import {reviewArchitecture} from './domain/architecture-review'
import {readWorkspace,activeProject,activeScenario,deserialize,emptyWorkspace,project,scenario,select,MAX_PROJECTS,MAX_SCENARIOS,MAX_BYTES,workspaceContentSignature,preferredScenario,type Workspace} from './domain/workspace'
import {catalog,initial,blankModel,ingest,makeNode,makeEdge,uid,validate,entry,hasAppDependency,dependencyMode,removeGraphElements,type Model,type Kind,type Route,type FlowEdge,type Resources,type ExampleId} from './domain/model'
import {simulate,emptyResult,freshState,trafficColor,type Advice,type StatusCode} from './domain/simulation'
import {es,en,type Key} from './locales/dict'
import {liveKey,playingKey,translationKey,visualKey,requestVisualKey,runtimeControlsKey} from './components/context'
import {impact,technicalConfiguration} from './domain/resilience-labs'
import TraceInspector from './components/TraceInspector.vue'
import RequestPlayback from './components/RequestPlayback.vue'
import IncidentHistory from './components/IncidentHistory.vue'
import {MAX_INTERVENTIONS,replayInterventions,type Intervention} from './domain/interventions'
import RequestControls from './components/RequestControls.vue'
import RequestTracePanel from './components/RequestTracePanel.vue'
import RequestComparison from './components/RequestComparison.vue'
import {useRequestLab} from './domain/use-request-lab'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import {request,type Account} from './domain/auth'
import {confirmationKey} from './components/confirmation'
const props=defineProps<{account?:Account;initialWorkspace?:Workspace}>()
const emit=defineEmits<{logout:[]}>()
const ask=inject(confirmationKey)!
function confirmAction(message:Key,accept:Key='confirmAction',danger=false){return ask({title:t(danger?'confirmDanger':'confirmTitle'),message:t(message),accept:t(accept),cancel:t('cancelAction'),danger})}
const ExampleDialog=defineAsyncComponent(()=>import('./components/ExampleDialog.vue')),ArchitectureReview=defineAsyncComponent(()=>import('./components/ArchitectureReview.vue'))
const templateDialog=ref<{selected?:ExampleId;informationOnly?:boolean}|null>(null),reviewOpen=ref(false)
const ResilienceLab=defineAsyncComponent(()=>import('./components/ResilienceLab.vue'))
const resilienceOpen=ref<'library'|'faults'|null>(null)
const PlanningLab=defineAsyncComponent(()=>import('./components/PlanningLab.vue'))
const AccountDialog=defineAsyncComponent(()=>import('./components/AccountDialog.vue'))
const lab=ref<'advice'|'benchmarks'|'costs'|'templates'|null>(null),accountOpen=ref(false)
const WorkspaceManager=defineAsyncComponent(()=>import('./components/WorkspaceManager.vue'))
const key='archforge.workspace.v2'
const loaded=props.account?{value:props.initialWorkspace?deserialize(props.initialWorkspace):emptyWorkspace(),recovery:false}:readWorkspace(localStorage),workspaceState=ref<Workspace>(loaded.value),recovery=ref(loaded.recovery)
const homeRef=ref<InstanceType<typeof ProjectHome>|null>(null),serverBusy=ref(false),savedSignature=ref(workspaceContentSignature(loaded.value)),rememberedScenarios=new Map<string,string>()
const view=ref<'home'|'studio'>('home'),selectedModel=(w:Workspace)=>w.projects.length?ingest(activeScenario(w).model):blankModel('Untitled')
const model=ref<Model>(selectedModel(workspaceState.value)),showGuide=ref(true),hasRun=ref(false),newEndpointId=ref('')
const manager=ref<'projects'|'versions'|'compare'|null>(null)
const projectName=computed(()=>workspaceState.value.projects.length?activeProject(workspaceState.value).name:'')
const scenarioName=computed(()=>workspaceState.value.projects.length?activeScenario(workspaceState.value).name:'')
const projectScenarios=computed(()=>workspaceState.value.projects.length?activeProject(workspaceState.value).scenarios:[])
const dirty=computed(()=>{if(!props.account)return false;try{return workspaceContentSignature(syncWorkspace())!==savedSignature.value}catch{return true}})
watch(()=>[workspaceState.value.activeProjectId,workspaceState.value.activeScenarioId] as const,([p,s])=>{if(p&&s)rememberedScenarios.set(p,s)},{immediate:true,flush:'sync'})
function warnUnsaved(){if(dirty.value)toast(t('unsavedSwitchHint'))}
function beforeUnload(event:BeforeUnloadEvent){if(dirty.value){event.preventDefault();event.returnValue=''}}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))

const lang=ref<'es'|'en'>(localStorage.getItem('archforge.lang')==='en'?'en':'es')
const dark=ref(localStorage.getItem('archforge.theme')!=='light')
watch(lang,v=>{localStorage.setItem('archforge.lang',v);document.documentElement.lang=v},{immediate:true})
watch(dark,v=>{document.documentElement.classList.toggle('dark',v);localStorage.setItem('archforge.theme',v?'dark':'light')},{immediate:true})
const t=(k:Key)=> (lang.value==='es'?es:en)[k]??k
const playing=ref(false),live=ref(emptyResult()),simState=ref(freshState()),speed=ref(1),traceId=ref(''),impactTarget=ref('')
const requestLab=useRequestLab(model,speed,t),{mode:requestMode,playing:requestPlaying,report:requestReport,busy:requestBusy,eligibility:requestEligibility,visual:requestVisual}=requestLab
const requestCompareWorkspace=ref<Workspace|null>(null)
provide(requestVisualKey,requestVisual)
const continuousIncidents=ref<Intervention[]>([])
const continuousOffline=computed(()=>replayInterventions(continuousIncidents.value,simState.value.clock*1000))
const runtimeControls=computed(()=>{
 const discrete=requestMode.value!=='continuous',state=discrete?requestLab.incidentState.value:continuousOffline.value
 const active=discrete?requestLab.liveActive.value:hasRun.value
 const count=discrete?(requestReport.value?.incidents?.length??0):continuousIncidents.value.length
 return {active,canToggle:active&&count<MAX_INTERVENTIONS&&(!discrete||!requestLab.liveAwait.value),nodes:state.nodes,edges:state.edges,toggle:toggleRuntime}
})
provide(runtimeControlsKey,runtimeControls)
function toggleRuntime(kind:'node'|'edge',id:string){
 if(!runtimeControls.value.canToggle)return
 const offline=!(kind==='node'?runtimeControls.value.nodes:runtimeControls.value.edges).has(id),action={targetType:kind,targetId:id,offline}
 if(requestMode.value==='continuous')continuousIncidents.value=[...continuousIncidents.value,{...action,atMs:simState.value.clock*1000,observed:{success:live.value.completed,failed:live.value.failed,unit:'rps'}}]
 else requestLab.intervene(action)
}

let lastTickStart=freshState()
const history=ref<number[]>([]),failedHistory=ref<number[]>([]),activeHistory=ref<number[]>([])
const statusKeys:StatusCode[]=[200,401,404,429,503]
const selected=ref<{type:'global'|'node'|'edge'|'trace';id?:string}>({type:'global'})
const inspectorBody=ref<HTMLElement|null>(null)
watch(selected,()=>{void nextTick(()=>inspectorBody.value?.scrollTo({top:0}))})
const sidebarMode=ref<'project'|'components'>('project')
const drawer=ref<'none'|'catalog'|'inspector'>('none'),query=ref(''),notification=ref(''),file=ref<HTMLInputElement|null>(null)
const node=computed(()=>selected.value.type==='node'?model.value.nodes.find(n=>n.id===selected.value.id):undefined)
const edge=computed(()=>selected.value.type==='edge'?model.value.edges.find(e=>e.id===selected.value.id):undefined)
const metrics=computed(()=>node.value?live.value.node[node.value.id]:undefined)
const selectedCatalog=computed(()=>node.value?entry(node.value.data.kind):undefined)
const filteredTemplates=computed(()=>(model.value.templates??[]).filter(c=>[c.name,c.technology].join(' ').toLowerCase().includes(query.value.toLowerCase())))
const filtered=computed(()=>catalog.filter(c=>[t(c.kind),c.technology].join(' ').toLowerCase().includes(query.value.toLowerCase())))
const {screenToFlowCoordinate,fitView,getNodes,getEdges,getSelectedNodes,getSelectedEdges,addSelectedElements,removeSelectedElements,zoomIn,zoomOut,viewport}=useVueFlow({id:'studio'})
const canvasRef=ref<HTMLElement|null>(null),canvasTool=ref<'select'|'pan'>('select')
const graphSelection=computed(()=>({nodes:getSelectedNodes.value.map(n=>n.id),edges:getSelectedEdges.value.map(e=>e.id)}))
const selectionCount=computed(()=>graphSelection.value.nodes.length+graphSelection.value.edges.length)
const multipleSelection=computed(()=>selectionCount.value>1)
function clearSelection(){removeSelectedElements();selected.value={type:'global'}}
function focusCanvas(){canvasRef.value?.focus({preventScroll:true})}
function setCanvasTool(tool:'select'|'pan'){canvasTool.value=tool;if(tool==='pan')clearSelection();focusCanvas()}
function syncGraphInspector(){
 if(canvasTool.value!=='select')return
 const {nodes,edges}=graphSelection.value
 if(nodes.length===1&&edges.length===0){selected.value={type:'node',id:nodes[0]};drawer.value='inspector'}
 else if(edges.length===1&&nodes.length===0){selected.value={type:'edge',id:edges[0]};drawer.value='inspector'}
 else {selected.value={type:'global'};if(nodes.length+edges.length>1)drawer.value='inspector'}
}
function selectAllGraph(){removeSelectedElements();addSelectedElements([...getNodes.value,...getEdges.value]);void nextTick(syncGraphInspector)}
function canvasKeyboard(event:KeyboardEvent){
 if(event.defaultPrevented||event.isComposing||event.repeat||event.target instanceof Element&&event.target.closest('input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),dialog'))return
 if(event.key==='Escape'){clearSelection();focusCanvas();return}
 if(canvasTool.value!=='select')return
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){event.preventDefault();selectAllGraph()}
 else if(event.key==='Delete'&&(selectionCount.value||node.value||edge.value)){event.preventDefault();remove(true)}
}
function canvasPointer(event:PointerEvent){if(event.target instanceof Element&&event.target.closest('.vue-flow')&&!event.target.closest('button'))focusCanvas()}

function fitAfterLoad(){void nextTick(()=>{requestAnimationFrame(()=>{requestAnimationFrame(()=>fitView({padding:.16}))});setTimeout(()=>fitView({padding:.16}),150)})}
const nodeTypes={component:markRaw(ComponentNode)},edgeTypes={traffic:markRaw(TrafficEdge)}
const fmt=(n:number)=>Number.isFinite(n)?new Intl.NumberFormat(lang.value==='es'?'es-CL':'en-US',{maximumFractionDigits:1}).format(n):'∞'
const issue=computed(()=>hasRun.value&&live.value.issues.length?t(live.value.issues[0] as Key):'')
const origin=computed(()=>model.value.nodes.find(n=>n.data.kind==='source'))
const firstTarget=computed(()=>model.value.nodes.find(n=>n.data.kind!=='source'))
const linked=computed(()=>!!origin.value&&model.value.edges.some(e=>e.source===origin.value?.id))
const workloadReady=computed(()=>model.value.workload.users>0&&model.value.workload.interactions>0&&model.value.workload.endpoints.some(e=>e.weight>0))
const guideStep=computed(()=>!origin.value?0:!linked.value?1:!workloadReady.value?2:3)
const blankTarget=computed(()=>model.value.nodes.length===0&&model.value.edges.length===0&&model.value.workload.endpoints.length===0&&(!model.value.faults?.length)&&(!model.value.templates?.length)&&!model.value.costs&&(!workspaceState.value.projects.length||activeScenario(workspaceState.value).versions.length===0))
const findings=computed(()=>reviewArchitecture(model.value))
const canSimulate=computed(()=>guideStep.value===3&&validate(model.value).length===0)
const guideLabels:Key[]=['guideSourceLabel','guideConnectLabel','guideLoadLabel','guideRunLabel']
const guideTitles:Key[]=['guideEmptyTitle','guideConnectTitle','guideLoadTitle','guideRunTitle']
const guideHints:Key[]=['guideEmptyHint','guideConnectHint','guideLoadHint','guideRunHint']
const componentHelp:Record<Kind,Key>={source:'guideSource',gateway:'guideGateway',apiGateway:'guideApiGateway',rateLimiter:'guideRateLimiter',api:'guideApi',cache:'guideCache',database:'guideDatabase',queue:'guideQueue',worker:'guideWorker',cdn:'guideCdn',storage:'guideStorage',circuitBreaker:'guideCircuitBreaker',replicaRouter:'guideReplicaRouter',shardRouter:'guideShardRouter',sink:'guideSink'}
function guideConnect(){if(origin.value&&firstTarget.value)connect({source:origin.value.id,target:firstTarget.value.id,sourceHandle:null,targetHandle:null})}

const adviceKeys:Record<Advice['code'],Key>={scale:'scale',memory:'memoryAdvice',limit:'limitAdvice',queue:'queueAdvice',disabled:'disabledAdvice',cache:'cacheAdvice',disconnected:'disconnected'}
function toast(message:string){notification.value=message;window.setTimeout(()=>{if(notification.value===message)notification.value=''},3500)}
provide(liveKey,live);provide(playingKey,playing);provide(translationKey,t)
const visual=computed(()=>{
 const events=live.value.trace?.events??[],traceNodes=new Set(events.map(e=>e.nodeId)),traceEdges=new Set(events.flatMap(e=>e.edgeId?[e.edgeId]:[]))
 const [kind,id]=impactTarget.value.split(':'),reach=id?impact(model.value,kind==='edge'?'edge':'node',id,live.value):null
 return {speed:speed.value,traceId:traceId.value,traceNodes,traceEdges,impactNodes:new Set(reach?.nodes??[]),impactEdges:new Set(reach?.edges??[])}
})
provide(visualKey,visual)
let interval:ReturnType<typeof setInterval>|undefined,saveTimer:ReturnType<typeof setTimeout>|undefined
function refresh(advance=false){
 if(!hasRun.value){live.value=emptyResult();return}
 if(advance)lastTickStart=simState.value
 const result=simulate(model.value,lastTickStart,1,traceId.value||undefined,replayInterventions(continuousIncidents.value,lastTickStart.clock*1000))
 live.value=result
 if(result.issues.length){if(playing.value)stop();return}
 if(advance){simState.value=result.state;history.value=[...history.value.slice(-29),result.completed];failedHistory.value=[...failedHistory.value.slice(-29),result.failed];activeHistory.value=[...activeHistory.value.slice(-29),Object.values(result.edgeActive).reduce((a,b)=>a+b,0)]}
}
function stop(){requestLab.stop();playing.value=false;if(interval)clearInterval(interval);interval=undefined}
function arm(){if(interval)clearInterval(interval);interval=setInterval(()=>refresh(true),1000/speed.value)}
function start(){if(requestMode.value!=='continuous'){if(requestReport.value||requestLab.liveActive.value)requestLab.toggle();else requestLab.startLive();prepareRequestTrace();showGuide.value=false;return}if(playing.value){stop();return}if(!canSimulate.value){toast(t('guideWaiting'));return}hasRun.value=true;showGuide.value=false;refresh();if(live.value.issues.length)return;playing.value=true;refresh(true);if(playing.value)arm()}
function step(){if(!canSimulate.value){toast(t('guideWaiting'));return}stop();hasRun.value=true;refresh(true)}
function reset(){continuousIncidents.value=[];requestLab.reset();stop();hasRun.value=false;simState.value=freshState();lastTickStart=freshState();history.value=[];failedHistory.value=[];activeHistory.value=[];refresh()}
watch(requestMode,()=>{reset();traceId.value='';impactTarget.value='';if(requestMode.value!=='continuous')prepareRequestTrace();if(model.value.nodes.length)fitAfterLoad()})
watch(requestReport,(value,previous)=>{if(value&&!previous&&model.value.nodes.length){showGuide.value=false;fitAfterLoad()}})
function openRequestComparison(){try{stop();requestCompareWorkspace.value=syncWorkspace()}catch{toast(t('invalidDocument'))}}
const requestCompareSettings=computed(()=>({...requestLab.settings.value,mode:requestMode.value==='continuous'?'single' as const:requestMode.value,...(requestMode.value==='single'?{count:1,spreadMs:0}:{})}))
watch(speed,()=>{if(playing.value)arm()})
watch(traceId,()=>refresh())
function prepareRequestTrace(){removeSelectedElements();selected.value={type:'trace'};if(window.matchMedia('(min-width:881px)').matches)drawer.value='inspector';else drawer.value='none'}
function openTrace(){removeSelectedElements();selected.value={type:'trace'};drawer.value='inspector';if(requestMode.value==='continuous'&&!traceId.value)traceId.value=model.value.workload.endpoints[0]?.id??''}
function inspectTarget(type:'node'|'edge',id:string){removeSelectedElements();selected.value={type,id};drawer.value='inspector'}
function openResilience(tab:'library'|'faults'){try{ingest(model.value);stop();resilienceOpen.value=tab}catch{toast(t('invalidDocument'))}}
function syncWorkspace():Workspace{
 const next=deserialize(workspaceState.value);if(next.projects.length)activeScenario(next).model=ingest(model.value);return deserialize(next)
}
async function saveLocal(show=false){
 if(props.account){if(show)void server('PUT');return}
 try{
  if(recovery.value){if(!show)return;if(!await confirmAction('confirmRecovery','save',true))return}
  const next=syncWorkspace();localStorage.setItem(key,JSON.stringify(next));workspaceState.value=next;recovery.value=false;if(show)toast(t('saved'))
 }catch(error){if(show)toast(t((error instanceof Error&&error.message in es?error.message:'error') as Key))}
}
function loadTemplate(candidate:Model,name:string){if(blankTarget.value){replace(candidate);showGuide.value=true;templateDialog.value=null;toast(t('templateImported'))}else{saveAlternative(candidate,name);templateDialog.value=null}}
function showExample(id:ExampleId,informationOnly=true){resilienceOpen.value=null;templateDialog.value={selected:id,informationOnly}}
function openLab(tab:'advice'|'benchmarks'|'costs'|'templates'){try{ingest(model.value);stop();lab.value=tab}catch{toast(t('invalidDocument'))}}
function saveAlternative(candidate:Model,name:string){try{const next=syncWorkspace(),p=activeProject(next);if(p.scenarios.length>=MAX_SCENARIOS)throw Error('workspaceLimit');const created=scenario(name.slice(0,120),candidate);p.scenarios.push(created);select(next,p.id,created.id);const validated=deserialize(next);applyWorkspace(validated,true);lab.value=null;resilienceOpen.value=null;toast(t('trialSaved'))}catch{toast(t('workspaceLimit'))}}
function openManager(tab:'projects'|'versions'|'compare'){
 if(!workspaceState.value.projects.length){view.value='home';return}
 try{stop();workspaceState.value=syncWorkspace();manager.value=tab}catch(error){toast(t((error instanceof Error&&error.message in es?error.message:'error') as Key))}
}
function applyWorkspace(next:Workspace,reload:boolean){
 try{const clean=deserialize(next);workspaceState.value=clean;if(!clean.projects.length){view.value='home';manager.value=null;reload=true}if(reload){stop();clearSelection();canvasTool.value='select';model.value=selectedModel(clean);requestLab.resetJourneys();traceId.value='';impactTarget.value='';newEndpointId.value='';reset();showGuide.value=!canSimulate.value;if(view.value==='studio')fitAfterLoad()}
  if(!props.account&&!recovery.value)localStorage.setItem(key,JSON.stringify(clean))
 }catch(error){toast(t((error instanceof Error&&error.message in es?error.message:'error') as Key))}
}
function showProjectMenu(){sidebarMode.value='project';drawer.value=drawer.value==='catalog'?'none':'catalog'}
function showComponents(){sidebarMode.value='components';drawer.value='catalog'}
function goHome(){try{stop();requestLab.reset();templateDialog.value=null;reviewOpen.value=false;workspaceState.value=syncWorkspace();view.value='home';drawer.value='none';saveLocal();warnUnsaved();return true}catch{toast(t('invalidDocument'));return false}}
function quickCreate(){if(view.value==='studio'&&!goHome())return;void nextTick(()=>homeRef.value?.begin())}
function openProject(projectId:string,scenarioId?:string){
 try{const next=syncWorkspace(),target=scenarioId??preferredScenario(next,projectId,rememberedScenarios.get(projectId))
  if(view.value==='studio'&&next.activeProjectId===projectId&&next.activeScenarioId===target)return true
  select(next,projectId,target);view.value='studio';sidebarMode.value='project';drawer.value='none';applyWorkspace(next,true);warnUnsaved();return true
 }catch{toast(t('invalidWorkspace'));return false}
}
function switchScenario(event:Event){const input=event.target as HTMLSelectElement;if(!openProject(workspaceState.value.activeProjectId,input.value))input.value=workspaceState.value.activeScenarioId}

function createProject(name:string,resources:Resources,example:boolean){try{const next=syncWorkspace();if(next.projects.length>=MAX_PROJECTS)throw Error('workspaceLimit');const m=example?initial():blankModel(name);m.title=name;m.resources=resources;const p=project(name,m,t('baseline'));next.projects.push(p);select(next,p.id,p.scenarios[0]!.id);view.value='studio';sidebarMode.value='project';drawer.value='none';applyWorkspace(next,true);showGuide.value=true}catch(e){toast(t((e instanceof Error&&e.message in es?e.message:'error') as Key))}}
async function removeProject(id:string){if(!await confirmAction('confirmProjectDelete','remove',true))return;try{const next=syncWorkspace();next.projects=next.projects.filter(p=>p.id!==id);if(!next.projects.length){applyWorkspace(emptyWorkspace(),true);return}if(next.activeProjectId===id){const p=next.projects[0]!;select(next,p.id,p.scenarios[0]!.id)}applyWorkspace(next,true)}catch{toast(t('invalidWorkspace'))}}
async function importHome(file:File){try{if(file.size>MAX_BYTES*2)throw Error('workspaceLimit');const raw=JSON.parse(await file.text());if(raw?.version===1){const next=syncWorkspace();if(next.projects.length>=MAX_PROJECTS)throw Error('workspaceLimit');const m=ingest(raw),p=project(m.title,m,t('baseline'));next.projects.push(p);select(next,p.id,p.scenarios[0]!.id);applyWorkspace(next,true)}else{const imported=deserialize(raw);if(!await confirmAction('confirmWorkspaceImport','import',true))return;applyWorkspace(imported,true)}toast(t('loaded'))}catch{toast(t('invalidWorkspace'))}}
const simulationSignature=()=>JSON.stringify({resources:model.value.resources,workload:model.value.workload,nodes:model.value.nodes.map(n=>({id:n.id,kind:n.data.kind,config:n.data.config})),edges:model.value.edges.map(e=>({id:e.id,source:e.source,target:e.target,data:e.data})),faults:model.value.faults})
let signature=simulationSignature()
watch(model,()=>{const next=simulationSignature();if(signature!==next){signature=next;continuousIncidents.value=[];requestLab.reset();if(!canSimulate.value){stop();hasRun.value=false}simState.value=freshState();lastTickStart=freshState();if(traceId.value&&!model.value.workload.endpoints.some(ep=>ep.id===traceId.value))traceId.value='';const [kind,id]=impactTarget.value.split(':');if(id&&!(kind==='edge'?model.value.edges:model.value.nodes).some(item=>item.id===id))impactTarget.value='';history.value=[];failedHistory.value=[];activeHistory.value=[];refresh(playing.value)}
 else if(!playing.value)refresh();if(saveTimer)clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveLocal(),450)},{deep:true})
onBeforeUnmount(()=>{window.removeEventListener('beforeunload',beforeUnload);stop();clearTimeout(saveTimer);saveLocal()})
function selectNode(_e:NodeMouseEvent){void nextTick(syncGraphInspector)}
function selectEdge(_e:EdgeMouseEvent){void nextTick(syncGraphInspector)}
function selectGlobal(){clearSelection();drawer.value='inspector'}
function add(kind:Kind,position?:{x:number;y:number}){
 removeSelectedElements();canvasTool.value='select'
 if(kind==='source'&&model.value.nodes.some(n=>n.data.kind==='source')){toast(t('oneSource'));return}
 if(model.value.nodes.length>=100){toast(t('documentLimit'));return}
 const p=position??{x:model.value.nodes.length?Math.min(99500,Math.max(0,...model.value.nodes.map(n=>n.position.x))+300):0,y:120}
 const n=makeNode(kind,p.x,p.y);n.data.label=t(kind);model.value.nodes.push(n);selected.value={type:'node',id:n.id};drawer.value='inspector';if(!position)fitAfterLoad()
}
function addTemplate(id:string,position?:{x:number;y:number}){removeSelectedElements();canvasTool.value='select';try{const template=ingest(model.value).templates?.find(n=>n.id===id);if(!template||model.value.nodes.length>=100)throw Error();const p=position??{x:Math.min(99500,Math.max(0,...model.value.nodes.map(n=>n.position.x))+245),y:120};const n=makeNode(template.kind,p.x,p.y);n.data={kind:template.kind,label:template.name,technology:template.technology,config:structuredClone(template.config)};model.value.nodes.push(n);selected.value={type:'node',id:n.id};drawer.value='inspector';fitAfterLoad()}catch{toast(t('invalidTemplates'))}}
function dragTemplate(e:DragEvent,id:string){e.dataTransfer?.setData('application/archforge-template',id);if(e.dataTransfer)e.dataTransfer.effectAllowed='copy'}
function drag(e:DragEvent,kind:Kind){e.dataTransfer?.setData('application/archforge',kind);if(e.dataTransfer)e.dataTransfer.effectAllowed='copy'}
function drop(e:DragEvent){const template=e.dataTransfer?.getData('application/archforge-template');if(template){addTemplate(template,screenToFlowCoordinate({x:e.clientX,y:e.clientY}));return}const kind=e.dataTransfer?.getData('application/archforge') as Kind;if(catalog.some(c=>c.kind===kind)) add(kind,screenToFlowCoordinate({x:e.clientX,y:e.clientY}))}
function connect(c:Connection){
 if(!c.source||!c.target)return
 const source=model.value.nodes.find(n=>n.id===c.source),target=model.value.nodes.find(n=>n.id===c.target),links=model.value.edges.filter(e=>e.source===c.source)
 if(!source||!target)return
 if(source.data.kind==='circuitBreaker'&&links.length){toast(t('breakerHint'));return}
 if(['replicaRouter','shardRouter'].includes(source.data.kind)&&target.data.kind!=='database'){toast(t('invalidEdge'));return}
 const e=makeEdge(c.source,c.target)
 if(source.data.kind==='replicaRouter'){e.data.replicaRole=links.some(e=>e.data.replicaRole==='primary')?'replica':'primary';e.data.lagMs=0}
 if(source.data.kind==='shardRouter'){const count=source.data.config.shard?.count??2,index=Array.from({length:count},(_,i)=>i).find(i=>!links.some(e=>e.data.shardIndex===i));if(index===undefined){toast(t('shardHint'));return}e.data.shardIndex=index}
 const candidate={...model.value,edges:[...model.value.edges,e]},errors=validate(candidate,true)
 if(errors.length){toast(t(errors[0] as Key));return}model.value.edges.push(e);if(hasAppDependency(source)&&source.data.config.dependencyMode!=='optional')source.data.config.dependencyMode='required';removeSelectedElements();selected.value={type:'edge',id:e.id}
}
async function remove(useGraphSelection=false){
 const nodes=useGraphSelection&&selectionCount.value?graphSelection.value.nodes:node.value?[node.value.id]:[]
 const edges=useGraphSelection&&selectionCount.value?graphSelection.value.edges:edge.value?[edge.value.id]:[]
 if(!nodes.length&&!edges.length)return
 if(nodes.length+edges.length>1&&!await confirmAction('confirmDeleteSelection','deleteSelection',true)){focusCanvas();return}
 if(!useGraphSelection&&multipleSelection.value)clearSelection()
 stop();model.value=removeGraphElements(model.value,nodes,edges);clearSelection();focusCanvas()
}
function addEndpoint(){if(model.value.workload.endpoints.length>=100)return;newEndpointId.value=uid();model.value.workload.endpoints.push({id:newEndpointId.value,method:'GET',path:'/api/resource',weight:1,calls:1,complexity:1,client:'Web',credentialsPct:100,durationFactor:1})}
function setRoute(e:FlowEdge,route:Route){const previous=e.data.route;e.data.route=route;const errors=validate(model.value,true);if(errors.length){e.data.route=previous;toast(t(errors[0] as Key))}}
function replace(m:Model){stop();clearSelection();canvasTool.value='select';model.value=ingest(m);requestLab.resetJourneys();traceId.value='';impactTarget.value='';reset();saveLocal();fitAfterLoad()}
function download(){try{const data=JSON.stringify(ingest(model.value),null,2);const a=document.createElement('a');const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.download='archforge-flow.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{toast(t('error'))}}
async function upload(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];try{if(!f)return;if(f.size>2_000_000)throw Error('documentLimit');replace(ingest(JSON.parse(await f.text())));toast(t('loaded'))}catch(err){toast(t((err instanceof Error&&err.message in es?err.message:'invalidDocument') as Key))}finally{input.value=''}}
async function server(method:'GET'|'PUT'){
 if(serverBusy.value)return
 if(!props.account){toast(t('noServer'));return}
 serverBusy.value=true
 try{
  const next=method==='PUT'?syncWorkspace():null
  const sentSignature=next?workspaceContentSignature(next):null
  let legacy=false,res=await request('/api/workspace',method,next??undefined)
  if(method==='GET'&&res.status===404&&props.account.role==='admin'){
   legacy=true;res=await request('/api/legacy-workspace')
   if(res.status===404)res=await request('/api/architecture')
  }
  if(res.status===401){toast(t('sessionExpired'));return}
  if(!res.ok)throw Error()
  if(method==='GET'){const next=deserialize(await res.json());if(!await confirmAction('confirmWorkspaceImport','import',true))return;applyWorkspace(next,true);if(!legacy)savedSignature.value=workspaceContentSignature(next);toast(legacy?t('unsavedSwitchHint'):t('loaded'))}
  else {savedSignature.value=sentSignature!;toast(dirty.value?t('savedSnapshotPending'):t('serverSaved'))}
 }catch{toast(t('noServer'))}finally{serverBusy.value=false}
}
function spark(values:number[],ceiling=Math.max(1,...values)){return values.map((v,i)=>`${i/(Math.max(1,values.length-1))*150},${35-v/ceiling*31}`).join(' ')}
const historyMax=computed(()=>Math.max(1,...history.value,...failedHistory.value))
const isGatewayEdge=computed(()=>edge.value&&model.value.nodes.find(n=>n.id===edge.value?.source)?.data.kind==='apiGateway')
const canRoute=computed(()=>edge.value&&['cache','cdn'].includes(model.value.nodes.find(n=>n.id===edge.value?.source)?.data.kind??''))
const minimap=computed(()=>{const nodes=model.value.nodes;const minX=Math.min(0,...nodes.map(n=>n.position.x)),minY=Math.min(0,...nodes.map(n=>n.position.y));const w=Math.max(1,...nodes.map(n=>n.position.x+195))-minX,h=Math.max(1,...nodes.map(n=>n.position.y+125))-minY;return {nodes,minX,minY,w,h}})
const xy=(id:string)=>model.value.nodes.find(n=>n.id===id)?.position
const localIssue=computed(()=>recovery.value?t('recovery'):'')
const edgeSourceKind=computed(()=>model.value.nodes.find(n=>n.id===edge.value?.source)?.data.kind)
const configPreview=computed(()=>{try{return node.value?technicalConfiguration(model.value,'node',node.value.id):edge.value?technicalConfiguration(model.value,'edge',edge.value.id):''}catch{return ''}})
async function copyConfig(){try{await navigator.clipboard.writeText(configPreview.value);toast(t('copied'))}catch{toast(t('error'))}}
function downloadConfig(){if(!configPreview.value)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([configPreview.value],{type:'application/json'}));a.href=url;a.download='archforge-component-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const codeKey:Record<StatusCode,Key>={200:'successStatus',401:'authStatus',404:'missingStatus',429:'limitStatus',503:'unavailableStatus'}
</script>
<template>
<UApp>
<div class="app-shell">
 <header class="topbar" :class="{'has-project-switch':workspaceState.projects.length>0}">
  <div class="brand"><span class="brand-mark"><UIcon name="i-lucide-boxes"/></span><strong>ArchForge</strong><span class="brand-divider"/> <span class="muted">{{t('studio')}}</span></div>
  <ProjectSwitcher v-if="workspaceState.projects.length" :projects="workspaceState.projects" :active-id="view==='studio'?workspaceState.activeProjectId:''" :connected="!!props.account" :dirty="dirty" @select="openProject" @create="quickCreate" @home="goHome"/>
  <div class="top-actions"><span v-if="dirty&&!workspaceState.projects.length" class="switch-dirty" role="status">{{t('unsavedChanges')}}</span>
   <UButton :aria-label="t('theme')" color="neutral" variant="ghost" :icon="dark?'i-lucide-sun':'i-lucide-moon'" @click="dark=!dark"/>
   <UButton :aria-label="t('language')" color="neutral" variant="ghost" @click="lang=lang==='es'?'en':'es'">{{lang.toUpperCase()}}</UButton>
   <UButton color="neutral" variant="outline" icon="i-lucide-save" :loading="serverBusy" @click="saveLocal(true)">{{t('save')}}</UButton>
   <UButton v-if="view==='studio'" :disabled="requestMode==='continuous'?(!canSimulate&&!playing):!!requestEligibility||requestBusy" :color="(playing||requestPlaying)?'warning':'primary'" :icon="(playing||requestPlaying)?'i-lucide-pause':'i-lucide-play'" @click="start">{{(playing||requestPlaying)?t('pause'):t('run')}}</UButton>
  </div>
 </header>
 <div v-if="view==='home'" class="workspace home-workspace"><nav class="rail global-rail"><button class="active" :title="t('myProjects')" :aria-label="t('myProjects')"><UIcon name="i-lucide-folder-open"/></button><span class="rail-space"/><button v-if="props.account" :title="t('account')" :aria-label="t('account')" @click="accountOpen=true"><UIcon name="i-lucide-user"/></button></nav><ProjectHome ref="homeRef" :workspace="workspaceState" :connected="!!props.account" :recovery="recovery" @create="createProject" @open="openProject" @remove="removeProject" @import="importHome" @load="server('GET')"/></div>
 <div v-else class="workspace">
  <nav class="rail global-rail">
   <button :title="t('backProjects')" :aria-label="t('backProjects')" @click="goHome"><UIcon name="i-lucide-folder-open"/></button>
   <button class="active" :title="t('menuShow')" :aria-label="t('menuShow')" @click="showProjectMenu"><UIcon name="i-lucide-workflow"/></button>
   <button :title="t('catalog')" :aria-label="t('catalog')" @click="showComponents"><UIcon name="i-lucide-blocks"/></button>
   <span class="rail-space"/>
   <button v-if="props.account" :title="t('account')" :aria-label="t('account')" @click="accountOpen=true"><UIcon name="i-lucide-user"/></button>
  </nav>
  <aside class="catalog-panel" :class="{'mobile-open':drawer==='catalog'}">
   <div class="panel-heading"><div class="context-project-heading"><span class="eyebrow">{{t('project')}}</span><h2>{{projectName}}</h2><label class="scenario-switch-label">{{t('scenario')}}<select :value="workspaceState.activeScenarioId" :aria-label="t('switchScenario')" @change="switchScenario"><option v-for="s in projectScenarios" :key="s.id" :value="s.id">{{s.name}}</option></select></label></div><UButton class="mobile-only" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="drawer='none'"/></div>
   <div class="context-tabs"><button :class="{active:sidebarMode==='project'}" @click="sidebarMode='project'">{{t('projectTab')}}</button><button :class="{active:sidebarMode==='components'}" @click="sidebarMode='components'">{{t('componentsTab')}}</button></div>
   <nav v-if="sidebarMode==='project'" class="project-menu" :aria-label="t('projectMenu')">
    <section><h3>{{t('designGroup')}}</h3>
     <button class="context-active" @click="drawer='none';clearSelection()"><UIcon name="i-lucide-workflow"/>{{t('flow')}}</button>
     <button @click="showComponents"><UIcon name="i-lucide-blocks"/>{{t('catalog')}}</button>
     <button @click="selectGlobal"><UIcon name="i-lucide-settings-2"/>{{t('projectSettings')}}</button>
    </section>
    <section><h3>{{t('learnGroup')}}</h3>
     <button @click="templateDialog={}"><UIcon name="i-lucide-blocks"/>{{t('architectureTemplates')}}</button>
     <button v-if="model.exampleId" @click="showExample(model.exampleId)"><UIcon name="i-lucide-info"/>{{t('exampleInfo')}}</button>
     <button @click="reviewOpen=true"><UIcon name="i-lucide-shield"/>{{t('architectureReview')}} <span v-if="findings.length" class="review-count">{{findings.length}}</span></button>
     <button @click="showGuide=!showGuide;drawer='none'"><UIcon name="i-lucide-info"/>{{t('guide')}}</button>
    </section>
    <details class="context-group"><summary>{{t('analysisGroup')}}</summary>
     <button @click="openLab('advice')"><UIcon name="i-lucide-lightbulb"/>{{t('recommendations')}}</button>
     <button @click="openLab('benchmarks')"><UIcon name="i-lucide-gauge"/>{{t('benchmarks')}}</button>
     <button @click="openResilience('faults')"><UIcon name="i-lucide-shield-alert"/>{{t('resilienceLab')}}</button>
     <button @click="openResilience('library')"><UIcon name="i-lucide-flask-conical"/>{{t('labLibrary')}}</button>
     <button @click="openTrace"><UIcon name="i-lucide-scan-line"/>{{t('observability')}}</button>
     <button @click="openLab('costs')"><UIcon name="i-lucide-wallet"/>{{t('costsExport')}}</button>
    </details>
    <details class="context-group"><summary>{{t('managementGroup')}}</summary>
     <button @click="openManager('projects')"><UIcon name="i-lucide-folder-open"/>{{t('scenarios')}}</button>
     <button @click="openManager('versions')"><UIcon name="i-lucide-history"/>{{t('versions')}}</button>
     <button @click="openManager('compare')"><UIcon name="i-lucide-git-compare"/>{{t('compare')}}</button>
     <button @click="openLab('templates')"><UIcon name="i-lucide-boxes"/>{{t('customTemplates')}}</button>
    </details>
   </nav>
   <template v-else>
   <div class="search"><UIcon name="i-lucide-search"/><input v-model="query" :placeholder="t('search')" :aria-label="t('search')"/></div>
   <p class="hint">{{t('drag')}}</p>
   <button v-for="c in filtered" :key="c.kind" class="catalog-item" draggable="true" :style="{'--node-accent':c.color}" @dragstart="drag($event,c.kind)" @click="add(c.kind)">
    <span class="catalog-icon"><UIcon :name="c.icon"/></span><span class="catalog-name"><strong>{{t(c.kind)}}</strong><small>{{c.technology}}</small></span><UIcon name="i-lucide-plus" class="add-icon"/>
   </button>
   <section v-if="filteredTemplates.length" class="catalog-custom"><h3>{{t('customTemplates')}}</h3><button v-for="item in filteredTemplates" :key="item.id" class="catalog-item" :style="{'--node-accent':entry(item.kind).color}" draggable="true" @dragstart="dragTemplate($event,item.id)" @click="addTemplate(item.id)"><span class="catalog-icon"><UIcon :name="entry(item.kind).icon"/></span><span class="catalog-name"><strong>{{item.name}}</strong><small>{{item.technology}}</small></span><UIcon name="i-lucide-plus" class="add-icon"/></button></section>
   </template>
   <div class="catalog-footer"><UIcon name="i-lucide-info"/><span>{{t('model')}}</span></div>
  </aside>
  <main class="central" :class="{'request-lab-active':requestMode!=='continuous'}">
   <section class="canvas-head">
    <div><div class="crumb">{{projectName}} / {{scenarioName}}</div><h1>{{model.title}}</h1></div>
    <div class="canvas-actions"><span class="run-status" :class="{running:playing||requestPlaying}"><i/>{{(playing||requestPlaying)?t('running'):(hasRun||requestReport)?t('paused'):t('draftStatus')}}</span><UButton v-if="model.exampleId" color="neutral" variant="ghost" size="sm" icon="i-lucide-info" @click="showExample(model.exampleId)">{{t('exampleInfo')}}</UButton><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-info" :aria-label="t('guideToggle')" @click="showGuide=!showGuide"/><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-settings-2" @click="selectGlobal">{{t('config')}}</UButton></div>
   </section>
   <section v-if="showGuide&&!(guideStep===3&&(hasRun||requestReport))" class="build-guide" :class="{'guide-compact':guideStep===3}">
    <header><div class="guide-steps"><span v-for="(label,i) in guideLabels" :key="label" :class="{done:i<guideStep||(i===3&&hasRun),current:i===guideStep&&!hasRun}"><UIcon v-if="i<guideStep||(i===3&&hasRun)" name="i-lucide-check-circle"/><b v-else>{{i+1}}</b>{{t(label)}}</span></div><UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-x" :aria-label="t('guideHide')" @click="showGuide=false"/></header>
    <div v-if="model.nodes.length&&guideStep!==3" class="guide-body"><div><strong>{{t(guideTitles[guideStep]!)}}</strong><p>{{t(guideHints[guideStep]!)}}</p></div>
     <UButton v-if="guideStep===0&&model.nodes.length" size="sm" icon="i-lucide-plus" @click="add('source')">{{t('guideSourceAction')}}</UButton>
     <UButton v-else-if="guideStep===1&&!firstTarget" size="sm" icon="i-lucide-plus" @click="add('api')">{{t('guideApiAction')}}</UButton>
     <UButton v-else-if="guideStep===1" size="sm" icon="i-lucide-arrow-right" @click="guideConnect">{{t('guideLink')}} {{origin?.data.label}} → {{firstTarget?.data.label}}</UButton>
     <UButton v-else-if="guideStep===2" size="sm" icon="i-lucide-settings-2" @click="selectGlobal()">{{t('guideLoadAction')}}</UButton>

    </div>
   </section>
   <RequestControls :lab="requestLab" :model="model" v-model:speed="speed" @compare="openRequestComparison" @trace="openTrace"/>
   <div v-if="hasRun&&requestMode==='continuous'" class="metrics">
    <div><span>{{t('offered')}}</span><strong>{{fmt(live.offered)}}<small> RPS</small></strong></div>
    <div><span>{{t('completed')}}</span><strong class="good">{{fmt(live.completed)}}<small> RPS</small></strong></div>
    <div><span>{{t('failed')}}</span><strong :class="{bad:live.failed>0}">{{fmt(live.failed)}}<small> RPS</small></strong></div>
    <div><span>{{t('latency')}}</span><strong>{{fmt(live.latencyMs)}}<small> ms</small></strong></div>
    <div><span>{{t('backlog')}}</span><strong>{{fmt(live.backlog)}}</strong></div>
   </div>
   <div ref="canvasRef" class="canvas" :class="['tool-'+canvasTool]" tabindex="0" :aria-label="t('flow')" @pointerdown.capture="canvasPointer" @keydown="canvasKeyboard" @contextmenu.prevent @dragover.prevent @drop.prevent="drop">
    <VueFlow id="studio" v-model:nodes="model.nodes" v-model:edges="model.edges" :node-types="nodeTypes" :edge-types="edgeTypes" :min-zoom=".15" :max-zoom="2.5" :default-edge-options="{type:'traffic'}" :delete-key-code="null" :selection-key-code="canvasTool==='select'" :selection-mode="SelectionMode.Full" :pan-on-drag="canvasTool==='pan'?true:[1,2]" :nodes-draggable="canvasTool==='select'" :nodes-connectable="canvasTool==='select'" :elements-selectable="canvasTool==='select'" :pan-activation-key-code="null" fit-view-on-init @connect="connect" @node-click="selectNode" @edge-click="selectEdge" @selection-end="syncGraphInspector" @pane-click="selected={type:'global'}">
     <Background :gap="22" :size="1" pattern-color="var(--grid-dot)"/>
    </VueFlow>
    <div class="canvas-tools" role="toolbar" :aria-label="t('canvasTools')">
     <button :class="{active:canvasTool==='select'}" :aria-pressed="canvasTool==='select'" :aria-label="t('selectTool')" :title="t('selectToolHint')" @click="setCanvasTool('select')"><UIcon name="i-lucide-mouse-pointer-2"/></button>
     <button :class="{active:canvasTool==='pan'}" :aria-pressed="canvasTool==='pan'" :aria-label="t('panTool')" :title="t('panToolHint')" @click="setCanvasTool('pan')"><UIcon name="i-lucide-hand"/></button>
     <span class="canvas-tool-divider"/>
     <button :disabled="canvasTool!=='select'||!model.nodes.length" :aria-label="t('selectAllGraph')" :title="t('selectAllHint')" @click="selectAllGraph();focusCanvas()"><UIcon name="i-lucide-scan"/></button>
     <button :disabled="canvasTool!=='select'||(!selectionCount&&!node&&!edge)" :aria-label="t('deleteSelection')" :title="t('deleteSelectionHint')" @click="remove(true)"><UIcon name="i-lucide-trash-2"/></button>
    </div>
    <div class="canvas-tools canvas-zoom" role="toolbar" :aria-label="t('zoomTools')">
     <button :aria-label="t('zoomOut')" :title="t('zoomOut')" :disabled="viewport.zoom<=.151" @click="zoomOut()"><UIcon name="i-lucide-minus"/></button>
     <span class="zoom-value" :aria-label="t('zoomLevel')" role="status">{{Math.round(viewport.zoom*100)}}%</span>
     <button :aria-label="t('zoomIn')" :title="t('zoomIn')" :disabled="viewport.zoom>=2.499" @click="zoomIn()"><UIcon name="i-lucide-plus"/></button>
     <span class="canvas-tool-divider"/>
     <button :aria-label="t('zoomFit')" :title="t('zoomFit')" :disabled="!model.nodes.length" @click="fitView({padding:.18})"><UIcon name="i-lucide-maximize"/></button>
    </div>
    <div v-if="!model.nodes.length" class="empty-canvas"><span><UIcon name="i-lucide-workflow"/></span><h2>{{t('guideEmptyTitle')}}</h2><p>{{t('guideEmptyHint')}}</p><UButton icon="i-lucide-plus" @click="add('source')">{{t('guideSourceAction')}}</UButton></div>
    <div v-if="localIssue&&!issue" class="canvas-error" role="alert">{{localIssue}}</div>
    <div v-if="issue" class="canvas-error" role="alert"><UIcon name="i-lucide-alert-triangle"/>{{issue}}</div>
    <div v-if="model.nodes.length" class="minimap" aria-hidden="true">
     <svg :viewBox="`${minimap.minX-40} ${minimap.minY-40} ${minimap.w+80} ${minimap.h+80}`">
      <line v-for="e in model.edges" :key="e.id" :x1="(xy(e.source)?.x??0)+90" :y1="(xy(e.source)?.y??0)+60" :x2="(xy(e.target)?.x??0)+90" :y2="(xy(e.target)?.y??0)+60" stroke="#70869a" stroke-width="5"/>
      <rect v-for="n in minimap.nodes" :key="n.id" :x="n.position.x" :y="n.position.y" width="195" height="125" rx="12" :fill="entry(n.data.kind).color" fill-opacity=".25" :stroke="entry(n.data.kind).color" stroke-width="3"/>
     </svg>
    </div>
    <div v-if="hasRun" class="canvas-legend"><div class="class-legend"><button v-for="ep in model.workload.endpoints.slice(0,6)" :key="ep.id" :title="ep.client+' · '+ep.method+' '+ep.path" :class="{active:traceId===ep.id}" @click="traceId=traceId===ep.id?'':ep.id;selected={type:'trace'};drawer='inspector'"><i :style="{background:trafficColor(ep.id)}"/>{{ep.method}} {{ep.path}}</button><span v-if="model.workload.endpoints.length>6">+{{model.workload.endpoints.length-6}}</span></div><span class="muted">{{t('trafficHint')}}</span></div>
   </div>
   <div v-if="requestMode==='continuous'&&(canSimulate||hasRun)" class="playback-bar"><span class="clock-value"><UIcon name="i-lucide-timer"/> {{t('simulationTime')}} <b>{{fmt(simState.clock)}} s</b></span><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-step-forward" :aria-label="t('stepTick')" :title="t('stepTick')" @click="step"/><span class="playback-spacer"/><button v-if="live.activeFaults.length" class="active-fault-chip" @click="openTrace"><UIcon name="i-lucide-alert-triangle"/> {{live.activeFaults.length}} {{t('faultsNow')}}</button><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-shield-alert" @click="openResilience('faults')">{{t('faultSchedule')}} <span v-if="model.faults?.length">({{model.faults.length}})</span></UButton></div>
   <RequestPlayback v-if="requestMode!=='continuous'" :lab="requestLab" @trace="openTrace"/>
   <footer class="bottom-bar"><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-maximize" @click="fitView({padding:.18})">{{t('fit')}}</UButton><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-rotate-ccw" @click="reset">{{t('reset')}}</UButton><span class="bottom-spacer"/><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-download" @click="download">{{t('export')}}</UButton><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-upload" @click="file?.click()">{{t('import')}}</UButton><input ref="file" type="file" accept=".json,application/json" hidden @change="upload"/></footer>
  </main>
  <aside class="inspector" :class="{'mobile-open':drawer==='inspector'}">
   <div class="panel-heading"><div><span class="eyebrow">{{t('inspector')}}</span><h2>{{multipleSelection?t('multipleSelection'):node?node.data.label:edge?t('edge'):selected.type==='trace'?t(requestMode==='continuous'?'observability':'requestTrace'):t('global')}}</h2></div><UButton class="mobile-only" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="drawer='none'"/></div>
   <div class="tab-bar"><button :class="{active:selected.type==='global'}" @click="selectGlobal">{{t('global')}}</button><button :disabled="!node" :class="{active:!!node}">{{t('node')}}</button><button :disabled="!edge" :class="{active:!!edge}">{{t('edge')}}</button><button :class="{active:selected.type==='trace'}" @click="openTrace">{{t(requestMode==='continuous'?'flowTrace':'requestTrace')}}</button></div>
   <div ref="inspectorBody" class="inspector-body">
    <div v-if="multipleSelection" class="selection-summary"><strong>{{graphSelection.nodes.length}} {{t('componentCount')}} · {{graphSelection.edges.length}} {{t('selectedConnections')}}</strong><p>{{t('multipleSelectionHint')}}</p><UButton block color="error" variant="outline" icon="i-lucide-trash-2" @click="remove(true)">{{t('deleteSelection')}}</UButton><UButton block color="neutral" variant="ghost" @click="clearSelection">{{t('clearSelection')}}</UButton></div>
    <RequestTracePanel v-else-if="selected.type==='trace'&&requestMode!=='continuous'" :lab="requestLab" :model="model"/>
    <TraceInspector v-else-if="selected.type==='trace'" :model="model" :live="live" v-model:trace-id="traceId" v-model:impact-target="impactTarget" @inspect="inspectTarget"/>
    <template v-else-if="node">
     <div class="selected-icon" :style="{'--node-accent':selectedCatalog?.color}"><span class="catalog-icon"><UIcon :name="selectedCatalog?.icon"/></span><div><strong>{{node.data.label}}</strong><small>{{node.data.technology}}</small></div></div>
     <div class="component-help"><strong><UIcon name="i-lucide-info"/> {{t('guideComponentTitle')}}</strong><p>{{t(componentHelp[node.data.kind])}}</p><UButton v-if="node.data.kind==='source'" size="sm" color="neutral" variant="outline" block @click="selectGlobal">{{t('configureSourceLoad')}}</UButton></div>
     <div v-if="metrics" class="stats-card" :class="metrics.health">
      <div class="stat-head"><span>{{t('health')}}</span><strong>{{t(metrics.health)}}</strong></div>
      <div class="stat-line"><span>{{t('capacity')}}</span><strong>{{fmt(metrics.capacity)}}</strong></div>
      <div class="stat-line"><span>{{t('processed')}}</span><strong>{{fmt(metrics.processed)}} RPS</strong></div>
      <div class="stat-line"><span>CPU</span><strong>{{fmt(metrics.cpu)}}%</strong></div><div class="meter"><i :style="{width:metrics.cpu+'%'}"/></div>
      <div class="stat-line"><span>{{t('memoryUsed')}}</span><strong>{{fmt(metrics.memoryMb)}} MB</strong></div>
      <div v-if="node.data.kind==='queue'" class="stat-line"><span>{{t('backlog')}}</span><strong>{{fmt(metrics.backlog)}}</strong></div>
      <div v-if="metrics.activeConnections>0||node.data.kind==='gateway'" class="stat-line"><span>{{t('activeConnections')}}</span><strong>{{fmt(metrics.activeConnections)}}</strong></div>
      <div v-if="metrics.faultIds.length" class="fault-indicator"><UIcon name="i-lucide-alert-triangle"/>{{metrics.faultIds.length}} {{t('faultsNow')}}</div>
      <div v-if="metrics.breakerPhase" class="stat-line"><span>{{t('breakerState')}}</span><strong :class="{bad:metrics.breakerPhase==='open'}">{{t(metrics.breakerPhase)}}</strong></div><div v-if="metrics.breakerNextPhase&&metrics.breakerNextPhase!==metrics.breakerPhase" class="stat-line"><span>{{t('breakerNext')}}</span><strong>{{t(metrics.breakerNextPhase)}}</strong></div><div v-if="metrics.breakerErrorPct!=null" class="stat-line"><span>{{t('breakerFeedback')}}</span><strong>{{fmt(metrics.breakerErrorPct)}}%</strong></div>
      <template v-if="metrics.replicationDemand>0"><div class="stat-line"><span>{{t('replayDemand')}}</span><strong>{{fmt(metrics.replicationDemand)}}</strong></div><div class="stat-line"><span>{{t('replayApplied')}}</span><strong>{{fmt(metrics.replicationApplied)}}</strong></div></template>
      <div v-if="metrics.dropped>0" class="status-inline"><span v-for="code in statusKeys.filter(c=>c!==200&&metrics?.status[c])" :key="code" :title="t(codeKey[code])" :class="'http-'+code">{{code}} · {{fmt(metrics.status[code])}}</span></div>
     </div>
     <section class="field-section runtime-section"><h3>{{t('runtimeAvailability')}}</h3><UButton :disabled="!runtimeControls.canToggle" color="neutral" variant="outline" block :icon="runtimeControls.nodes.has(node.id)?'i-lucide-power':'i-lucide-power-off'" @click="toggleRuntime('node',node.id)">{{t(runtimeControls.nodes.has(node.id)?'interventionOn':'interventionOff')}}</UButton><p class="hint">{{t('incidentTemporary')}}</p></section>
     <section class="field-section"><h3>{{t('config')}}</h3><label class="field">{{t('name')}}<input v-model.trim="node.data.label" maxlength="120"/></label><label class="field">{{t('technology')}}<input v-model.trim="node.data.technology" maxlength="120"/></label><label class="check"><input type="checkbox" v-model="node.data.config.enabled"/>{{t('enabled')}}</label><label v-if="node.data.kind!=='source'" class="check"><input type="checkbox" v-model="node.data.config.healthy"/>{{t('healthy')}}</label></section>
     <section v-if="hasAppDependency(node)" class="field-section"><h3>{{t('dependencyTitle')}}</h3><label class="field">{{t('dependencyMode')}}<select :value="dependencyMode(node,model.edges)" @change="node.data.config.dependencyMode=($event.target as HTMLSelectElement).value as NonNullable<typeof node.data.config.dependencyMode>"><option value="required">{{t('dependencyRequired')}}</option><option value="optional">{{t('dependencyOptional')}}</option><option value="local">{{t('dependencyLocal')}}</option></select></label><p class="hint">{{t('dependencyHint')}}</p><p v-if="dependencyMode(node,model.edges)==='required'&&!model.edges.some(e=>e.source===node?.id)" class="bad">{{t('ruleRequiredDependency')}}</p></section>
     <section v-if="node.data.kind==='gateway'" class="field-section"><h3>{{t('strategy')}}</h3><label class="field">{{t('strategy')}}<select v-model="node.data.config.strategy" :aria-label="t('strategy')"><option value="roundRobin">{{t('roundRobin')}}</option><option value="weightedRoundRobin">{{t('weightedRoundRobin')}}</option><option value="leastConnections">{{t('leastConnections')}}</option></select></label><label class="check"><input type="checkbox" v-model="node.data.config.healthCheck"/>{{t('healthCheck')}}</label><label class="check"><input type="checkbox" v-model="node.data.config.deepHealthCheck" :disabled="!node.data.config.healthCheck"/>{{t('deepHealthCheck')}}</label><p class="hint">{{t('deepHealthHint')}}</p><p class="hint">{{t('balanceHint')}}</p></section>
     <section v-if="['apiGateway','rateLimiter'].includes(node.data.kind)" class="field-section"><h3>{{t('policy')}}</h3><label v-if="node.data.kind==='apiGateway'" class="check"><input type="checkbox" v-model="node.data.config.authRequired"/>{{t('authRequired')}}</label><NumberField v-model="node.data.config.policyRps" :label="t('policyRps')"/><label class="field">{{t('rateScope')}}<select v-model="node.data.config.rateScope"><option value="global">{{t('globalScope')}}</option><option value="client">{{t('clientScope')}}</option></select></label><p class="hint">{{t('policyHint')}}</p></section>
     <section v-if="node.data.kind==='circuitBreaker'&&node.data.config.breaker" class="field-section"><h3>{{t('breakerPolicy')}}</h3><NumberField v-model="node.data.config.breaker.thresholdPct" :label="t('breakerThreshold')" :min="1" :max="100"/><NumberField :model-value="node.data.config.breaker.badTicks" @update:model-value="node.data.config.breaker!.badTicks=Math.floor($event)" :label="t('breakerTicks')" :min="1" :max="20"/><NumberField :model-value="node.data.config.breaker.cooldownSec" @update:model-value="node.data.config.breaker!.cooldownSec=Math.floor($event)" :label="t('breakerCooldown')" :min="1" :max="120"/><NumberField v-model="node.data.config.breaker.probeRps" :label="t('breakerProbeRps')" :min=".01" :max="1000000"/><p class="hint">{{t('breakerHint')}}</p></section>
     <section v-if="node.data.kind==='replicaRouter'&&node.data.config.replica" class="field-section"><h3>{{t('replicaPolicy')}}</h3><label class="check"><input type="checkbox" v-model="node.data.config.replica.readFallback"/>{{t('fallbackPrimary')}}</label><NumberField v-model="node.data.config.replica.maxLagMs" :label="t('maxReplicaLag')" :max="600000"/><NumberField v-model="node.data.config.replica.replayFactor" :label="t('replayFactor')" :max="10" :step=".1"/><p class="hint">{{t('replicaHint')}}</p></section>
     <section v-if="node.data.kind==='shardRouter'&&node.data.config.shard" class="field-section"><h3>{{t('shardPolicy')}}</h3><NumberField :model-value="node.data.config.shard.count" @update:model-value="node.data.config.shard!.count=Math.floor($event)" :label="t('shardCount')" :min="1" :max="32"/><p class="hint">{{t('shardHint')}}</p></section>
     <section v-if="!['source','sink'].includes(node.data.kind)" class="field-section">
      <h3>{{t('resources')}}</h3><label class="check"><input type="checkbox" v-model="node.data.config.inherit"/>{{t('inherit')}}</label>
      <div v-if="node.data.config.inherit" class="effective">{{model.resources.cores}} vCPU · {{model.resources.memoryMb}} MB · {{model.resources.os}}</div>
      <template v-else><NumberField v-model="node.data.config.resources.cores" :label="t('cores')" :min="1" :max="256"/><NumberField v-model="node.data.config.resources.memoryMb" :label="t('memory')" :min="128" :max="1048576"/><label class="field">{{t('os')}}<select v-model="node.data.config.resources.os"><option>Linux</option><option>Windows Server</option><option>Other</option></select></label></template>
      <details class="endpoint advanced-fields"><summary>{{t('advancedModel')}}</summary><div class="endpoint-fields"><p class="hint">{{t('advancedModelHint')}}</p><NumberField v-model="node.data.config.cpuMs" :label="t('cpuMs')" :step=".1" :max="60000"/><NumberField v-model="node.data.config.serviceMs" :label="t('serviceMs')" :step=".1" :max="600000"/><NumberField v-model="node.data.config.baseMb" :label="t('baseMb')" :max="1048576"/><NumberField v-model="node.data.config.requestMb" :label="t('requestMb')" :step=".1" :max="1048576"/><NumberField v-model="node.data.config.limitRps" :label="t('limit')"/>
      <NumberField v-if="['cache','cdn'].includes(node.data.kind)" v-model="node.data.config.hitRate" :label="t('hitRate')" :max="100"/>
      <NumberField v-if="node.data.kind==='queue'" v-model="node.data.config.queueLimit" :label="t('queueLimit')"/>
      </div></details>
      <p v-if="node.data.config.calibration" class="hint">{{t('calibrationOrigin')}}: {{node.data.config.calibration.sample.label}} · {{node.data.config.calibration.sample.rps}} RPS</p><p class="hint">{{t('limitHint')}}</p>
     </section>
     <UButton color="neutral" variant="outline" block size="sm" icon="i-lucide-shield-alert" @click="openResilience('faults')">{{t('faultSchedule')}}</UButton>
     <UButton block color="error" variant="outline" icon="i-lucide-trash-2" @click="remove()">{{t('remove')}}</UButton>
    </template>
    <template v-else-if="edge">
     <section class="field-section"><h3>{{model.nodes.find(n=>n.id===edge?.source)?.data.label}} → {{model.nodes.find(n=>n.id===edge?.target)?.data.label}}</h3><p class="hint">{{t('guideConnectionExplain')}}</p><UButton :disabled="!runtimeControls.canToggle" color="neutral" variant="outline" block :icon="runtimeControls.edges.has(edge.id)?'i-lucide-plug':'i-lucide-unplug'" @click="toggleRuntime('edge',edge.id)">{{t(runtimeControls.edges.has(edge.id)?'interventionOn':'interventionOff')}}</UButton><p class="hint">{{t('incidentTemporary')}}</p><div v-if="hasRun" class="stats-card"><span>{{t('processed')}}</span><strong class="big">{{fmt(live.edge[edge.id]??0)}} RPS</strong></div>
      <div v-if="live.edgeFaults[edge.id]?.length" class="fault-indicator"><UIcon name="i-lucide-alert-triangle"/>{{t('faultActive')}}</div><div v-if="live.edgeDropped[edge.id]" class="stat-line"><span>{{t('linkDropped')}}</span><strong class="bad">{{fmt(live.edgeDropped[edge.id]??0)}}</strong></div>
      <template v-if="(live.edgeReplication[edge.id]??0)>0"><div class="stat-line"><span>{{t('replayDemand')}}</span><strong>{{fmt(live.edgeReplication[edge.id]??0)}}</strong></div><div class="stat-line"><span>{{t('replayApplied')}}</span><strong>{{fmt(live.edgeReplayApplied[edge.id]??0)}}</strong></div></template>
      <template v-if="edgeSourceKind==='replicaRouter'"><label class="field">{{t('replicaRole')}}<select v-model="edge.data.replicaRole"><option value="primary">{{t('primaryRole')}}</option><option value="replica">{{t('readReplicaRole')}}</option></select></label><NumberField v-if="edge.data.replicaRole==='replica'" :model-value="edge.data.lagMs??0" :label="t('assumedLag')" :max="600000" @update:model-value="edge.data.lagMs=$event"/></template>
      <NumberField v-if="edgeSourceKind==='shardRouter'" :model-value="edge.data.shardIndex??0" :label="t('shardIndex')" :max="31" @update:model-value="edge.data.shardIndex=Math.floor($event)"/>
      <div v-if="live.edgeActive[edge.id]" class="stat-line"><span>{{t('activeConnections')}}</span><strong>{{fmt(live.edgeActive[edge.id]??0)}}</strong></div>
      <div v-if="isGatewayEdge" class="field-section"><h3>{{t('routing')}}</h3><label class="field">{{t('matchMethod')}}<select v-model="edge.data.method"><option v-for="method in ['*','GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']" :key="method">{{method}}</option></select></label><label class="field">{{t('matchPath')}}<input v-model.trim="edge.data.path" maxlength="200"/></label><label class="check"><input v-model="edge.data.fallback" type="checkbox"/>{{t('fallback')}}</label><p class="hint">{{t('routeHint')}}</p></div>
      <div v-if="Object.keys(live.edgeClasses[edge.id]??{}).length" class="edge-class-list"><h3>{{t('trafficClasses')}}</h3><div v-for="(rate,id) in live.edgeClasses[edge.id]" :key="id" class="stat-line"><span><i class="class-dot" :style="{background:trafficColor(String(id))}"/> {{model.workload.endpoints.find(ep=>ep.id===id)?.path??id}}</span><strong>{{fmt(rate)}} RPS</strong></div></div>
      <NumberField v-model="edge.data.weight" :label="t('weight')" :min=".01" :max="10000" :step=".1"/><NumberField v-model="edge.data.networkMs" :label="t('networkMs')" :max="600000" :step=".1"/>
      <label v-if="canRoute" class="field">{{t('route')}}<select :value="edge.data.route" @change="setRoute(edge,($event.target as HTMLSelectElement).value as Route)"><option value="all">{{t('all')}}</option><option value="hit">{{t('hit')}}</option><option value="miss">{{t('miss')}}</option></select></label><p class="hint">{{t('edgeHint')}}</p>
     </section><UButton color="error" variant="outline" block icon="i-lucide-trash-2" @click="remove()">{{t('remove')}}</UButton>
    </template>
    <template v-else>
     <section class="field-section"><h3>{{t('project')}}</h3><label class="field">{{t('title')}}<input v-model.trim="model.title" maxlength="120"/></label></section>
     <section class="field-section"><h3>{{t('workload')}}</h3><p class="hint">{{t('globalLoadHint')}}</p><NumberField v-model="model.workload.users" :label="t('users')" :max="10000000"/><NumberField v-model="model.workload.interactions" :label="t('interactions')" :max="1000" :step=".1"/><div class="stat-line"><span>{{t('endpoints')}}</span><strong>{{model.workload.endpoints.length}}</strong></div></section>
     <section class="field-section"><h3>{{t('resources')}}</h3><div class="two-fields"><NumberField v-model="model.resources.cores" :label="t('cores')" :min="1" :max="256"/><NumberField v-model="model.resources.memoryMb" :label="t('memory')" :min="128" :max="1048576"/></div><label class="field">{{t('os')}}<select v-model="model.resources.os"><option>Linux</option><option>Windows Server</option><option>Other</option></select></label><p class="hint">{{t('limitHint')}}</p></section>
     <section class="field-section"><h3>{{t('endpoints')}} <span class="pill">{{model.workload.endpoints.length}}</span></h3><p class="hint">{{t('endpointSetupHint')}}</p>
      <details v-for="ep in model.workload.endpoints" :key="ep.id" :open="ep.id===newEndpointId" class="endpoint"><summary><i class="class-dot" :style="{background:trafficColor(ep.id)}"/><span :class="ep.method==='GET'?'good':'violet'">{{ep.method}}</span><span>{{ep.path}}</span></summary><div class="endpoint-fields"><label class="field">{{t('method')}}<select v-model="ep.method"><option v-for="method in ['GET','POST','PUT','PATCH','DELETE']" :key="method">{{method}}</option></select></label><label class="field">{{t('path')}}<input v-model.trim="ep.path" maxlength="200"/></label><NumberField v-model="ep.weight" :label="t('weight')" :max="10000"/><NumberField v-model="ep.calls" :label="t('calls')" :min="1" :max="1000"/><NumberField v-model="ep.complexity" :label="t('complexity')" :min=".01" :max="1000" :step=".1"/><label class="field">{{t('client')}}<input v-model.trim="ep.client" maxlength="80"/></label><NumberField v-model="ep.credentialsPct" :label="t('credentialsPct')" :max="100" :step=".1"/><NumberField v-model="ep.durationFactor" :label="t('durationFactor')" :min=".01" :max="1000" :step=".1"/><label class="field">{{t('shardKey')}}<input v-model="ep.shardKey" maxlength="120"/></label><UButton color="error" variant="ghost" size="xs" @click="model.workload.endpoints=model.workload.endpoints.filter(e=>e.id!==ep.id)">{{t('removeEndpoint')}}</UButton></div></details>
      <UButton color="neutral" variant="outline" block icon="i-lucide-plus" size="sm" @click="addEndpoint">{{t('addEndpoint')}}</UButton><p class="hint">{{t('endpointsHint')}}</p>
     </section>
    </template>
    <IncidentHistory v-if="requestMode==='continuous'&&continuousIncidents.length" :rows="continuousIncidents" :model="model" :clock="simState.clock*1000"/>
    <details v-if="configPreview&&selected.type!=='trace'" class="endpoint config-preview"><summary>{{t('technicalConfig')}}</summary><p class="hint">{{t('technicalHint')}}</p><pre>{{configPreview}}</pre><div class="manager-row"><UButton size="xs" color="neutral" variant="outline" @click="copyConfig">{{t('copyConfig')}}</UButton><UButton size="xs" color="neutral" variant="outline" icon="i-lucide-download" @click="downloadConfig">{{t('exportConfig')}}</UButton></div></details>
    <p v-if="!hasRun&&selected.type!=='trace'" class="hint">{{t('noResultsYet')}}</p>
    <template v-if="hasRun&&selected.type!=='trace'">
    <section class="field-section"><h3><UIcon name="i-lucide-activity"/> {{t('live')}}</h3><div class="stats-card history-card"><div class="stat-line"><span>{{t('completed')}}</span><strong class="good">{{fmt(live.completed)}}</strong></div><svg viewBox="0 0 150 36"><path d="M0 35 H150" stroke="currentColor" opacity=".15"/><polyline :points="spark(history,historyMax)" stroke="#2dd4bf" stroke-width="1.5" fill="none"/><polyline :points="spark(failedHistory,historyMax)" stroke="#f87171" stroke-width="1.5" fill="none"/></svg></div></section>
    <section class="field-section"><h3>{{t('statusCodes')}}</h3><div v-for="code in statusKeys" :key="code" class="stat-line"><span><b class="status-token" :class="'http-'+code">{{code}}</b> {{t(codeKey[code])}}</span><strong>{{fmt(live.status[code])}}</strong></div><div class="stats-card history-card"><div class="stat-line"><span>{{t('activeConnections')}}</span><strong>{{fmt(Object.values(live.edgeActive).reduce((a,b)=>a+b,0))}}</strong></div><svg viewBox="0 0 150 36"><polyline :points="spark(activeHistory)" stroke="#a78bfa" stroke-width="1.5" fill="none"/></svg></div></section>
    <section class="field-section"><h3><UIcon name="i-lucide-lightbulb"/> {{t('advice')}}</h3><UButton block size="sm" variant="outline" icon="i-lucide-lightbulb" @click="openLab('advice')">{{t('analyze')}}</UButton><div v-for="a in live.advice" :key="a.nodeId+a.code" class="advice"><UIcon name="i-lucide-alert-triangle"/><div><strong>{{model.nodes.find(n=>n.id===a.nodeId)?.data.label}}</strong><p>{{t(adviceKeys[a.code])}}</p></div></div><p v-if="!live.advice.length&&!issue" class="hint">{{t('none')}}</p></section>
    </template>
    <div v-if="selected.type!=='trace'" class="server-controls"><p v-if="props.account" class="hint">{{t('connectedHint')}}</p><UButton v-if="props.account" size="sm" color="neutral" variant="outline" block @click="server('PUT')">{{t('saveWorkspace')}}</UButton><UButton v-if="props.account" size="sm" color="neutral" variant="outline" block @click="server('GET')">{{t('loadWorkspace')}}</UButton><UButton size="sm" color="neutral" variant="outline" block icon="i-lucide-flask-conical" @click="openResilience('library')">{{t('labLibrary')}}</UButton></div>
   </div>
  </aside>
 </div>
 <ExampleDialog v-if="templateDialog" :selected="templateDialog.selected" :information-only="templateDialog.informationOnly" :can-replace-blank="blankTarget" @close="templateDialog=null" @load="loadTemplate"/>
 <ArchitectureReview v-if="reviewOpen" :model="model" @close="reviewOpen=false" @inspect="reviewOpen=false;inspectTarget('node',$event)"/>
 <ResilienceLab v-if="resilienceOpen" :model="model" :initial-tab="resilienceOpen" @close="resilienceOpen=null" @update="replace" @create="saveAlternative" @info="showExample($event,false)"/>
 <PlanningLab v-if="lab" :model="model" :initial-tab="lab" :selected-node-id="node?.id" @close="lab=null" @update="replace" @alternative="saveAlternative"/>
 <AccountDialog v-if="accountOpen&&props.account" :account="props.account" @close="accountOpen=false" @logout="emit('logout')"/>
 <WorkspaceManager v-if="manager"  :workspace="workspaceState" :initial-tab="manager" @apply="applyWorkspace" @close="manager=null"/>
 <div v-if="notification" class="toast" role="status">{{notification}}</div>
</div>
<RequestComparison v-if="requestCompareWorkspace" :workspace="requestCompareWorkspace" :settings="requestCompareSettings" @close="requestCompareWorkspace=null"/>
</UApp>
</template>
