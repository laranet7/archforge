<script setup lang="ts">
import {inject,onMounted,ref} from 'vue'
import {request,type Account} from '../domain/auth'
import {translationKey} from './context'
import {confirmationKey} from './confirmation'
const ask=inject(confirmationKey)!
const props=defineProps<{account:Account}>()
const emit=defineEmits<{close:[];logout:[]}>()
const t=inject(translationKey)!,dialog=ref<HTMLDialogElement|null>(null),users=ref<Account[]>([]),username=ref(''),password=ref(''),oldPassword=ref(''),newPassword=ref(''),error=ref(''),notice=ref(''),busy=ref(false)
async function list(){if(props.account.role!=='admin')return;try{const res=await request('/api/accounts');if(!res.ok)throw Error();users.value=await res.json()}catch{error.value=t('accountError')}}
onMounted(()=>{dialog.value?.showModal();void list()})
async function create(){
 busy.value=true;error.value='';notice.value=''
 try{const res=await request('/api/accounts','POST',{username:username.value,password:password.value});if(!res.ok)throw Error();username.value='';notice.value=t('accountCreated');await list()}catch{error.value=t('accountError')}finally{password.value='';busy.value=false}
}
async function toggle(user:Account){
 if(!await ask({title:t('confirmTitle'),message:t(user.enabled?'disableAccount':'enableAccount')+' · '+user.username+'?',accept:t(user.enabled?'disableAccount':'enableAccount'),cancel:t('cancelAction'),danger:user.enabled}))return
 busy.value=true;error.value='';notice.value=''
 try{const res=await request('/api/accounts/'+encodeURIComponent(user.id)+'/enabled','PUT',{enabled:!user.enabled});if(!res.ok)throw Error();await list()}catch{error.value=t('accountError')}finally{busy.value=false}
}
async function changePassword(){
 busy.value=true;error.value='';notice.value=''
 try{const res=await request('/api/auth/password','POST',{currentPassword:oldPassword.value,newPassword:newPassword.value});if(!res.ok)throw Error();notice.value=t('passwordChanged')}catch{error.value=t('accountError')}finally{oldPassword.value='';newPassword.value='';busy.value=false}
}
</script>
<template>
<dialog ref="dialog" class="workspace-dialog account-dialog" @cancel.prevent="emit('close')">
 <header class="manager-header"><div><h2>{{t('account')}} · {{account.username}}</h2><p class="hint">{{t(account.role==='admin'?'adminRole':'memberRole')}}</p></div><UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('close')" @click="emit('close')"/></header>
 <div v-if="error" class="manager-error" role="alert">{{error}}</div><div v-if="notice" class="lab-notice" role="status">{{notice}}</div>
 <div class="manager-scroll manager-section">
  <p class="hint">{{t('connectedHint')}}</p>
  <div v-if="account.role==='admin'" class="lab-panel"><h3>{{t('accounts')}}</h3>
   <div v-for="user in users" :key="user.id" class="version-row"><span><strong>{{user.username}}</strong><small>{{t(user.role==='admin'?'adminRole':'memberRole')}} · {{t(user.enabled?'enabled':'disabled')}}</small></span><UButton v-if="user.role==='member'" :disabled="busy" color="neutral" variant="outline" size="xs" @click="toggle(user)">{{t(user.enabled?'disableAccount':'enableAccount')}}</UButton></div>
   <form class="manager-section" @submit.prevent="create"><p class="hint">{{t('accountPasswordHint')}}</p><div class="manager-grid"><label class="field">{{t('username')}}<input v-model.trim="username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9._\-]+" autocomplete="off"/></label><label class="field">{{t('password')}}<input v-model="password" required type="password" minlength="12" maxlength="128" autocomplete="new-password"/></label></div><UButton type="submit" :loading="busy" icon="i-lucide-plus">{{t('createAccount')}}</UButton></form>
   <p class="hint">{{t('legacyHint')}}</p>
  </div>
  <form class="lab-panel" @submit.prevent="changePassword"><h3>{{t('changePassword')}}</h3><label class="field">{{t('currentPassword')}}<input v-model="oldPassword" required type="password" maxlength="128" autocomplete="current-password"/></label><label class="field">{{t('newPassword')}}<input v-model="newPassword" required type="password" minlength="12" maxlength="128" autocomplete="new-password"/></label><UButton type="submit" :loading="busy" variant="outline" color="neutral">{{t('changePassword')}}</UButton></form>
  <UButton color="error" variant="outline" @click="emit('logout')">{{t('signOut')}}</UButton>
 </div>
</dialog>
</template>
