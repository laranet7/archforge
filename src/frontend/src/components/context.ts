import type { InjectionKey, Ref } from 'vue'
import type { Result } from '../domain/simulation'
import type { Translate } from '../locales/dict'
export const liveKey:InjectionKey<Ref<Result>>=Symbol('live')
export const playingKey:InjectionKey<Ref<boolean>>=Symbol('playing')
export const translationKey:InjectionKey<Translate>=Symbol('translation')

export interface FlowVisual {speed:number;traceId:string;traceNodes:Set<string>;traceEdges:Set<string>;impactNodes:Set<string>;impactEdges:Set<string>}
export const visualKey:InjectionKey<Readonly<Ref<FlowVisual>>>=Symbol('visual')
import type {RequestVisual} from '../domain/use-request-lab'
export const requestVisualKey:InjectionKey<Readonly<Ref<RequestVisual>>>=Symbol('requestVisual')

export interface RuntimeControls {active:boolean;canToggle:boolean;nodes:ReadonlySet<string>;edges:ReadonlySet<string>;toggle:(kind:'node'|'edge',id:string)=>void}
export const runtimeControlsKey:InjectionKey<Readonly<Ref<RuntimeControls>>>=Symbol('runtimeControls')
