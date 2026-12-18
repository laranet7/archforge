<script setup lang="ts">
import {onMounted,ref,useId} from 'vue'
import type {Confirmation} from './confirmation'
defineProps<{request:Confirmation}>()
const emit=defineEmits<{answer:[boolean]}>()
const dialog=ref<HTMLDialogElement|null>(null),titleId=useId(),messageId=useId()
onMounted(()=>dialog.value?.showModal())
function answer(value:boolean){dialog.value?.close();emit('answer',value)}
</script>
<template>
 <dialog ref="dialog" class="workspace-dialog confirm-dialog" role="alertdialog" :aria-labelledby="titleId" :aria-describedby="messageId" @cancel.prevent="answer(false)">
  <div class="confirm-body">
   <div class="confirm-icon" :class="{danger:request.danger}"><UIcon :name="request.danger?'i-lucide-trash-2':'i-lucide-info'"/></div>
   <div><h2 :id="titleId">{{request.title}}</h2><p :id="messageId">{{request.message}}</p></div>
  </div>
  <footer class="confirm-footer">
   <UButton v-if="!request.alert" autofocus color="neutral" variant="outline" @click="answer(false)">{{request.cancel}}</UButton>
   <UButton :autofocus="request.alert" :color="request.danger?'error':'primary'" @click="answer(true)">{{request.accept}}</UButton>
  </footer>
 </dialog>
</template>
