const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { writeAtomic } = require('./performance')
const { inspect, MAX_WIDTH, MAX_HEIGHT } = require('./imageInfo')
const DEFAULTS = Object.freeze({accent:'#a78bfa',panel:'#171127',shade:50,reduceMotion:false})
const MAX_OUTPUT_BYTES=3*1024*1024
const MAX_BACKGROUNDS=8
const directory=appData=>path.join(appData,'Aurorion','appearance')
const settingsPath=appData=>path.join(directory(appData),'preferences.json')
const validSlot=slot=>Number.isInteger(slot)&&slot>=1&&slot<=MAX_BACKGROUNDS
const backgroundPath=(appData,slot=1)=>{
    if(!validSlot(slot))throw new Error('Fundo inválido.')
    return path.join(directory(appData),slot===1?'background.jpg':'background-'+slot+'.jpg')
}
const color=(input,fallback)=>typeof input==='string'&&/^#[0-9a-f]{6}$/i.test(input)?input.toLowerCase():fallback
function validate(input={}){
    if(!input||typeof input!=='object')input={}
    return {accent:color(input.accent,DEFAULTS.accent),panel:color(input.panel,DEFAULTS.panel),
        shade:Number.isInteger(input.shade)?Math.max(0,Math.min(100,input.shade)):DEFAULTS.shade,reduceMotion:input.reduceMotion===true}
}
async function preferences(appData){
    try{
        const file=settingsPath(appData),stat=await fs.lstat(file)
        if(stat.isFile()&&stat.size<=4096){
            const data=JSON.parse(await fs.readFile(file,'utf8'))
            return {...validate(data),activeBackground:Object.hasOwn(data,'activeBackground')?(validSlot(data.activeBackground)?data.activeBackground:null):1}
        }
    }catch{}
    return {...DEFAULTS,activeBackground:1} // Migrate the existing 0.4.1/0.4.2 JPEG without copying it.
}
async function gallery(appData){
    const items=await Promise.all(Array.from({length:MAX_BACKGROUNDS},async(_,i)=>{
        const id=i+1
        try{
            const file=backgroundPath(appData,id),info=await fs.lstat(file)
            if(info.isFile()&&info.size>0&&info.size<=MAX_OUTPUT_BYTES){
                const url=pathToFileURL(file)
                url.searchParams.set('v',info.mtimeMs+'-'+info.size)
                return {id,url:url.toString()}
            }
        }catch{}
        return null
    }))
    return items.filter(Boolean)
}
async function read(appData){
    const [prefs,images]=await Promise.all([preferences(appData),gallery(appData)])
    const current=images.find(image=>image.id===prefs.activeBackground)
    return {...validate(prefs),activeBackground:current?.id??null,backgroundUrl:current?.url??null,backgrounds:images.map(({id})=>({id,label:'Fundo '+id})),maxBackgrounds:MAX_BACKGROUNDS}
}
async function savePreferences(appData,prefs){
    await writeAtomic(settingsPath(appData),JSON.stringify(prefs,null,2)+'\n')
}
async function save(appData,input){
    const old=await read(appData)
    await savePreferences(appData,{...validate(input),activeBackground:old.activeBackground})
    return read(appData)
}
async function selectBackground(appData,slot){
    const state=await read(appData)
    if(slot!==null&&(!validSlot(slot)||!state.backgrounds.some(b=>b.id===slot)))throw new Error('Fundo não encontrado.')
    await savePreferences(appData,{...validate(state),activeBackground:slot})
    return read(appData)
}
async function setBackground(appData,input,decode){
    if(!(input instanceof Uint8Array)||!input.byteLength||input.byteLength>MAX_OUTPUT_BYTES)throw new Error('Imagem otimizada inválida.')
    const bytes=Buffer.from(input)
    const info=inspect(bytes)
    if(info.format!=='jpeg'||info.width>MAX_WIDTH||info.height>MAX_HEIGHT)throw new Error('Imagem otimizada fora do limite.')
    if(!decode(bytes,info))throw new Error('Não foi possível ler a imagem.')
    const state=await read(appData)
    const used=new Set(state.backgrounds.map(b=>b.id))
    // Never replace an existing file, including an invalid/malformed gallery file.
    for(let slot=1;slot<=MAX_BACKGROUNDS;slot++){
        if(used.has(slot))continue
        const file=backgroundPath(appData,slot)
        try{await fs.lstat(file);continue}catch(error){if(error.code!=='ENOENT')throw error}
        await writeAtomic(file,bytes)
        return selectBackground(appData,slot)
    }
    throw new Error('Galeria cheia. Remova um fundo antes de importar outro.')
}
async function clearBackground(appData){return selectBackground(appData,null)}
async function removeBackground(appData,slot){
    if(!validSlot(slot))throw new Error('Fundo inválido.')
    const state=await read(appData)
    if(!state.backgrounds.some(b=>b.id===slot))throw new Error('Fundo não encontrado.')
    if(state.activeBackground===slot)await selectBackground(appData,null)
    await fs.rm(backgroundPath(appData,slot),{force:true})
    return read(appData)
}
async function reset(appData){
    await savePreferences(appData,{...DEFAULTS,activeBackground:null})
    return read(appData)
}
module.exports={DEFAULTS,MAX_OUTPUT_BYTES,MAX_BACKGROUNDS,directory,backgroundPath,validate,read,save,setBackground,selectBackground,removeBackground,clearBackground,reset}
