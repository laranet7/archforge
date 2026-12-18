<script setup lang="ts">
const p=withDefaults(defineProps<{label:string;modelValue:number;min?:number;max?:number;step?:number}>(),{min:0,max:1000000000,step:1})
const emit=defineEmits<{'update:modelValue':[number]}>()
function change(event:Event){const input=event.target as HTMLInputElement;const val=input.valueAsNumber;if(Number.isFinite(val)){const n=Math.min(p.max,Math.max(p.min,val));emit('update:modelValue',n);input.value=String(n)}else input.value=String(p.modelValue)}
</script>
<template><label class="field"><span>{{label}}</span><input type="number" :value="modelValue" :min="min" :max="max" :step="step" @change="change"/></label></template>
