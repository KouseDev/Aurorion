// Optional, user-initiated text-only feed; no webview, scripts or remote images.
const bundled=require('../../aurorion-news.json')
const FEED='https://raw.githubusercontent.com/KouseDev/Aurorion/main/HeliosLauncher-master/app/aurorion-news.json'
const MAX_BYTES=16*1024
const links=new Set(['site','events','discord','wiki'])
function validate(data){
    if(!data||!Array.isArray(data.items)||data.items.length>8||!data.items.length)throw new Error('Notícias inválidas.')
    const ids=new Set()
    return data.items.map(item=>{
        if(!item||typeof item.id!=='string'||!/^[a-z0-9-]{1,48}$/.test(item.id)||ids.has(item.id)||
           typeof item.title!=='string'||!item.title.trim()||item.title.length>100||
           typeof item.text!=='string'||!item.text.trim()||item.text.length>500||!links.has(item.link))throw new Error('Notícia inválida.')
        ids.add(item.id)
        return {id:item.id,title:item.title,text:item.text,link:item.link}
    })
}
function local(){return {items:validate(bundled),source:'local'}}
async function refresh(fetcher=fetch){
    try{
        const response=await fetcher(FEED,{redirect:'error',signal:AbortSignal.timeout(5000),headers:{accept:'application/json'}})
        if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_BYTES)throw new Error('Feed indisponível.')
        const reader=response.body.getReader(),chunks=[]
        let bytes=0
        try{
            while(true){
                const {done,value}=await reader.read()
                if(done)break
                bytes+=value.byteLength
                if(bytes>MAX_BYTES)throw new Error('Feed muito grande.')
                chunks.push(Buffer.from(value))
            }
        }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
        return {items:validate(JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'))),source:'remote'}
    }catch{return {...local(),source:'fallback'}}
}
module.exports={local,refresh,validate,FEED,MAX_BYTES}
