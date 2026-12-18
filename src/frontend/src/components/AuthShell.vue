<script setup lang="ts">
import {onMounted,ref,watch,provide,onBeforeUnmount} from 'vue'
import App from '../App.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import {confirmationKey,type Confirmation} from './confirmation'
import {request,type Account} from '../domain/auth'
import {deserialize,type Workspace} from '../domain/workspace'
import {es,en,type Key} from '../locales/dict'
const confirmation=ref<Confirmation|null>(null)
let resolveConfirmation:((value:boolean)=>void)|undefined
function ask(request:Confirmation):Promise<boolean>{
 if(resolveConfirmation)return Promise.resolve(false)
 confirmation.value=request
 return new Promise(resolve=>{resolveConfirmation=resolve})
}
function answer(value:boolean){const resolve=resolveConfirmation;resolveConfirmation=undefined;confirmation.value=null;resolve?.(value)}
provide(confirmationKey,ask)
onBeforeUnmount(()=>answer(false))
const state=ref<'checking'|'login'|'online'|'offline'|'blocked'>('checking')
const account=ref<Account|null>(null),initialWorkspace=ref<Workspace|undefined>(),username=ref(''),password=ref(''),problem=ref(''),busy=ref(false)
const lang=ref<'es'|'en'>(localStorage.getItem('archforge.lang')==='en'?'en':'es')
const t=(k:Key)=>(lang.value==='es'?es:en)[k]
watch(lang,v=>{localStorage.setItem('archforge.lang',v);document.documentElement.lang=v},{immediate:true})
document.documentElement.classList.toggle('dark',localStorage.getItem('archforge.theme')!=='light')
async function open(user:Account){const res=await request('/api/workspace');if(res.status===401){state.value='login';return}if(!res.ok&&res.status!==404)throw Error();initialWorkspace.value=res.ok?deserialize(await res.json()):undefined;account.value=user;state.value='online'}
async function check(){
 state.value='checking';problem.value=''
 try{const res=await request('/api/auth/session')
  if(res.status===401){state.value='login';return}
  if(!res.ok){if(import.meta.env.DEV&&[404,500,502,503,504].includes(res.status)){state.value='offline';return}throw Error()}
  await open(await res.json() as Account)
 }catch{state.value='blocked';if(import.meta.env.DEV)state.value='offline'}
}
onMounted(check)
async function login(){
 if(busy.value)return;busy.value=true;problem.value=''
 try{const res=await request('/api/auth/login','POST',{username:username.value,password:password.value});password.value=''
  if(!res.ok){problem.value=t('authInvalid');return}
  await open(await res.json() as Account)
 }catch{problem.value=t('authUnavailable')}finally{busy.value=false;password.value=''}
}
async function logout(){
 const translate=(k:Key)=>(localStorage.getItem('archforge.lang')==='en'?en:es)[k]
 if(!await ask({title:translate('signOut'),message:translate('signOutConfirm'),accept:translate('signOut'),cancel:translate('cancelAction'),danger:true}))return
 try{const res=await request('/api/auth/logout','POST');if(!res.ok&&res.status!==401)throw Error()
  account.value=null;initialWorkspace.value=undefined;state.value='login';problem.value='';password.value=''
 }catch{await ask({title:translate('error'),message:translate('authUnavailable'),accept:translate('close'),cancel:translate('cancelAction'),alert:true})}
}
</script>
<template>
 <App v-if="state==='online'&&account" :account="account" :initial-workspace="initialWorkspace" @logout="logout"/>
 <App v-else-if="state==='offline'"/>
 <UApp v-else>
  <main class="auth-shell"><div class="auth-card">
   <div class="auth-head"><div class="brand"><span class="brand-mark"><UIcon name="i-lucide-boxes"/></span><strong>ArchForge</strong></div><UButton color="neutral" variant="ghost" size="sm" @click="lang=lang==='es'?'en':'es'">{{lang.toUpperCase()}}</UButton></div>
   <template v-if="state==='login'">
    <h1>{{t('signIn')}}</h1><form class="auth-form" @submit.prevent="login">
     <label class="field">{{t('username')}}<input v-model.trim="username" autocomplete="username" required maxlength="40"/></label>
     <label class="field">{{t('password')}}<input v-model="password" type="password" autocomplete="current-password" required maxlength="128"/></label>
     <p v-if="problem" role="alert" class="bad">{{problem}}</p>
     <UButton type="submit" block :loading="busy" icon="i-lucide-shield">{{t('signIn')}}</UButton>
    </form>
   </template>
   <template v-else-if="state==='blocked'"><p role="alert" class="hint">{{t('authUnavailable')}}</p><UButton block @click="check">{{t('retry')}}</UButton></template>
   <p v-else class="hint" role="status">{{t('analyzing')}}</p>
  </div></main>
 </UApp>
 <ConfirmDialog v-if="confirmation" :request="confirmation" @answer="answer"/>
</template>
