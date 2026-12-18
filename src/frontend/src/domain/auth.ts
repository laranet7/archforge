export interface Account {id:string;username:string;role:'admin'|'member';enabled:boolean}
export async function request(path:string,method='GET',body?:unknown):Promise<Response>{
 const headers:Record<string,string>={}
 if(method!=='GET'&&method!=='HEAD')headers['X-ArchForge-Request']='1'
 if(body!==undefined)headers['Content-Type']='application/json'
 return fetch(path,{method,headers,credentials:'same-origin',cache:'no-store',...(body!==undefined?{body:JSON.stringify(body)}:{})})
}
