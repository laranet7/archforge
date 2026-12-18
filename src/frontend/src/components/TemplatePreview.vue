<script setup lang="ts">
import {computed,useId} from 'vue'
import {entry,type ExampleId} from '../domain/model'
import {templateModel} from '../domain/examples'
const props=defineProps<{example:ExampleId;compact?:boolean}>()
const markerId=useId(),graph=computed(()=>templateModel(props.example))
const layout=computed(()=>{
 const nodes=graph.value.nodes,w=158,h=48,minX=Math.min(...nodes.map(n=>n.position.x)),minY=Math.min(...nodes.map(n=>n.position.y))
 // Normalize the real template layout, rather than suggesting a linear path for branching templates.
 const points=nodes.map(n=>({id:n.id,label:n.data.label,color:entry(n.data.kind).color,x:18+(n.position.x-minX)*.78,y:18+(n.position.y-minY)*.55}))
 const byId=new Map(points.map(p=>[p.id,p]))
 const links=graph.value.edges.flatMap(e=>{const a=byId.get(e.source),b=byId.get(e.target);if(!a||!b)return [];const x=a.x+w,y=a.y+h/2,X=b.x,Y=b.y+h/2,mid=(x+X)/2;return [{id:e.id,path:'M '+x+' '+y+' C '+mid+' '+y+' '+mid+' '+Y+' '+(X-5)+' '+Y}]})
 return {points,links,w,h,width:Math.max(...points.map(p=>p.x))+w+18,height:Math.max(...points.map(p=>p.y))+h+18}
})
</script>
<template>
 <svg class="template-preview" :class="{compact}" :viewBox="'0 0 '+layout.width+' '+layout.height" role="img" :aria-label="graph.title">
  <defs><marker :id="markerId" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#8198ad"/></marker></defs>
  <path v-for="link in layout.links" :key="link.id" :d="link.path" stroke="#8198ad" stroke-width="2" fill="none" :marker-end="'url(#'+markerId+')'"/>
  <g v-for="n in layout.points" :key="n.id" :transform="'translate('+n.x+' '+n.y+')'">
   <rect :width="layout.w" :height="layout.h" rx="9" :fill="n.color" fill-opacity=".11" :stroke="n.color" stroke-opacity=".7"/>
   <circle cx="15" cy="24" r="4" :fill="n.color"/>
   <text x="26" y="28" font-size="12" font-weight="600" fill="currentColor">{{n.label.length>20?n.label.slice(0,19)+'…':n.label}}</text>
  </g>
 </svg>
</template>
