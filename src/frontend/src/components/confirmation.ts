import type {InjectionKey} from 'vue'
export interface Confirmation {
 title:string
 message:string
 accept:string
 cancel:string
 danger?:boolean
 alert?:boolean
}
export type ConfirmAction=(request:Confirmation)=>Promise<boolean>
export const confirmationKey:InjectionKey<ConfirmAction>=Symbol('confirmation')
