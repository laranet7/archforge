import type { InjectionKey, Ref } from 'vue'
import type { Result } from '../domain/simulation'
import type { Translate } from '../locales/dict'
export const liveKey:InjectionKey<Ref<Result>>=Symbol('live')
export const playingKey:InjectionKey<Ref<boolean>>=Symbol('playing')
export const translationKey:InjectionKey<Translate>=Symbol('translation')
