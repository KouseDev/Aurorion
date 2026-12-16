const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { writeAtomic } = require('./performance')
const { inspect, MAX_WIDTH, MAX_HEIGHT } = require('./imageInfo')
const DEFAULTS = Object.freeze({accent:'#a78bfa',panel:'#171127',shade:50})
const MAX_OUTPUT_BYTES=3*1024*1024
const directory=appData=>path.join(appData,'Aurorion','appearance')
const settingsPath=appData=>path.join(directory(appData),'preferences.json')
const backgroundPath=appData=>path.join(directory(appData),'background.jpg')
const color=(input,fallback)=>typeof input==='string'&&/^#[0-9a-f]{6}$/i.test(input)?input.toLowerCase():fallback
function validate(input={}){
    if(!input||typeof input!=='object')input={}
    return {accent:color(input.accent,DEFAULTS.accent),panel:color(input.panel,DEFAULTS.panel),
        shade:Number.isInteger(input.shade)?Math.max(0,Math.min(100,input.shade)):DEFAULTS.shade}
}
async function read(appData){
    let preferences=DEFAULTS
    try{
        const file=settingsPath(appData)
        if((await fs.stat(file)).size<=4096)preferences=validate(JSON.parse(await fs.readFile(file,'utf8')))
    }catch{}
    let backgroundUrl=null
    try{
        const file=backgroundPath(appData),info=await fs.lstat(file)
        if(info.isFile()&&info.size>0&&info.size<=MAX_OUTPUT_BYTES){
            const url=pathToFileURL(file)
            url.searchParams.set('v',info.mtimeMs+'-'+info.size)
            backgroundUrl=url.toString()
        }
    }catch{}
    return {...preferences,backgroundUrl}
}
async function save(appData,input){
    await writeAtomic(settingsPath(appData),JSON.stringify(validate(input),null,2)+'\n')
    return read(appData)
}
async function setBackground(appData,input,decode){
    if(!(input instanceof Uint8Array)||!input.byteLength||input.byteLength>MAX_OUTPUT_BYTES)throw new Error('Imagem otimizada inválida.')
    const bytes=Buffer.from(input)
    const info=inspect(bytes)
    if(info.format!=='jpeg'||info.width>MAX_WIDTH||info.height>MAX_HEIGHT)throw new Error('Imagem otimizada fora do limite.')
    if(!decode(bytes,info))throw new Error('Não foi possível ler a imagem.')
    await writeAtomic(backgroundPath(appData),bytes)
    return read(appData)
}
async function clearBackground(appData){
    await fs.rm(backgroundPath(appData),{force:true})
    return read(appData)
}
async function reset(appData){
    await fs.rm(settingsPath(appData),{force:true})
    return clearBackground(appData)
}
module.exports={DEFAULTS,MAX_OUTPUT_BYTES,directory,backgroundPath,validate,read,save,setBackground,clearBackground,reset}
