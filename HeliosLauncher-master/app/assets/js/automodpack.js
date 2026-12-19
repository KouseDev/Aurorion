const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const manager = require('./downloadManager')

class AutoModpackError extends Error {}

function validateSpec(spec) {
    if (!spec || !/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/i.test(spec.version) ||
        spec.fileName !== `automodpack-${spec.version}.jar` ||
        !/^[a-f0-9]{64}$/.test(spec.sha256) ||
        !Number.isSafeInteger(spec.size) || spec.size < 1 || spec.size > 64 * 1024 * 1024) {
        throw new AutoModpackError('Configuração do AutoModpack inválida.')
    }
    const url = new URL(spec.downloadUrl)
    const prefix = '/data/k68glP2e/versions/'
    const parts = url.pathname.slice(prefix.length).split('/')
    if (url.origin !== 'https://cdn.modrinth.com' || url.username || url.password ||
        url.search || url.hash || !url.pathname.startsWith(prefix) ||
        parts.length !== 2 || !/^[a-zA-Z0-9]{8}$/.test(parts[0]) || parts[1] !== spec.fileName) {
        throw new AutoModpackError('Origem do AutoModpack inválida.')
    }
}

// Mod identity is not proof of origin. Never load executable code to inspect a mod.
const {inflateRawSync}=require('node:zlib')
const cacheEntries=new Map()
function metadata(zip,name) {
    const entry=zip.getEntry(name)
    if(!entry || entry.header.size>512*1024 || entry.header.compressedSize>1024*1024)return ''
    const raw=entry.getCompressedData()
    const data=entry.header.method===8 ? inflateRawSync(raw,{maxOutputLength:512*1024}) :
        entry.header.method===0 ? raw : null
    return data?.length===entry.header.size ? data.toString('utf8') : ''
}
async function identify(file,info,spec) {
    const key=[info.ino,info.size,info.mtimeMs,info.ctimeMs,spec.sha256].join(':')
    const known=cacheEntries.get(file)
    if(known?.key===key)return known.kind
    let kind='other'
    if(info.size===spec.size && await manager.hashFile(file)===spec.sha256)return 'pinned'
    if(info.size<22 || info.size>256*1024*1024)return 'unknown'
    const AdmZip=require('adm-zip')
    const bytes=await fs.readFile(file)
    try {
        const zip=new AdmZip(bytes)
        const neo=metadata(zip,'META-INF/neoforge.mods.toml')
        const forge=metadata(zip,'META-INF/mods.toml')
        const id=/^\s*modId\s*=\s*["']automodpack["']\s*(?:#.*)?$/im
        if(id.test(neo)||id.test(forge))kind='manual'
        else {
            const fabric=metadata(zip,'fabric.mod.json')
            if(fabric && JSON.parse(fabric)?.id==='automodpack')kind='fabric'
            else if(!neo && !forge && !fabric)kind='unknown'
        }
    }catch{kind='unknown'}
    if(cacheEntries.size>=2048)cacheEntries.clear()
    cacheEntries.set(file,{key,kind})
    return kind
}
async function scan(modsDir,spec) {
    validateSpec(spec)
    let entries
    try { entries=await fs.readdir(modsDir) }
    catch(error){if(error.code==='ENOENT')return [];throw error}
    const matches=[]
    for(const name of entries.sort()){
        if(!/\.jar$/i.test(name))continue
        const file=path.join(modsDir,name)
        const info=await fs.lstat(file)
        const named=/^auto[-_ ]?modpack(?:[^a-z]|$)/i.test(name)
        const kind=info.isFile()?await identify(file,info,spec):'unknown'
        if(kind==='manual'||kind==='pinned'||kind==='fabric')matches.push({name,kind})
        else if(name.toLowerCase()===spec.fileName.toLowerCase() || (named && kind==='unknown')){
            matches.push({name,kind:kind==='unknown' && info.isFile() && info.size<22 ? 'broken':'unrecognized'})
        }
    }
    return matches
}
async function status(modsDir,spec) {
    const matches=await scan(modsDir,spec)
    if(!matches.length)return 'missing'
    if(matches.length>1)return 'conflict'
    const {kind,name}=matches[0]
    if(kind==='pinned'||kind==='manual')return 'ready'
    if(kind==='broken' && name.toLowerCase()===spec.fileName.toLowerCase())return 'invalid'
    return 'conflict'
}
async function explainConflict(modsDir,spec) {
    const matches=await scan(modsDir,spec)
    const names=matches.map(m=>m.name).join(', ')
    if(matches.length>1)throw new AutoModpackError('Mais de um AutoModpack em mods: '+names+'. Deixe apenas uma cópia ativa. Para desativar uma, troque .jar por .jar.disabled.')
    if(matches[0]?.kind==='fabric')throw new AutoModpackError(names+' só declara suporte ao Fabric. Use a edição compatível com NeoForge.')
    throw new AutoModpackError('Não foi possível identificar o AutoModpack em '+names+'. Confira se o JAR está completo e é compatível com NeoForge. O arquivo foi preservado.')
}
function assertInstallable(state) {
    if (state === 'conflict') {
        throw new AutoModpackError('A pasta de mods mudou durante o download. Confira as cópias do AutoModpack e tente de novo.')
    }
    if (state === 'invalid') {
        throw new AutoModpackError('O AutoModpack está incompleto. Use Verificar e reparar para salvar um backup antes de restaurar a versão padrão.')
    }
}

async function downloadVerified(file,spec,fetchFile,report) {
    const meter=manager.meter(spec.size,stats=>report(stats.percent,stats))
    try{
        await manager.transferFile(file,{url:spec.downloadUrl,size:spec.size,sha256:spec.sha256},{
            fetchFile,allowed:url=>url.toString()===spec.downloadUrl,
            report:(loaded,delta,force)=>meter(file,loaded,delta,force),timeout:60000})
    }catch(error){
        if(!(error instanceof manager.DownloadError))throw error
        let message=error.message
        if(/integridade|incompleto/i.test(message))message='O download não passou na verificação SHA-256. Tente novamente.'
        if(/interrompido/i.test(message))message='Não foi possível baixar o AutoModpack. Tente novamente.'
        throw new AutoModpackError(message)
    }
}
const active=new Map()
async function runInstall(modsDir,spec,fetchFile,options,allowRepair) {
    if(active.has(modsDir)){await active.get(modsDir);return runInstall(modsDir,spec,fetchFile,options,allowRepair)}
    const task=installInternal(modsDir,spec,fetchFile,options,allowRepair)
    active.set(modsDir,task)
    try{return await task}
    finally {if(active.get(modsDir)===task)active.delete(modsDir)}
}
async function installInternal(modsDir,spec,fetchFile,{report=()=>{}}={},allowRepair) {
    const before=await status(modsDir,spec)
    if(before==='conflict')await explainConflict(modsDir,spec)
    if(before==='ready')return {installed:false}
    if(!(allowRepair&&before==='invalid'))assertInstallable(before)
    // Download and verify before moving a corrupt file; never replace a different
    // AutoModpack version or any other mod. The cache is outside the mods folder.
    const cache=path.join(path.dirname(modsDir),'.aurorion-downloads',spec.sha256+'.jar')
    await downloadVerified(cache,spec,fetchFile,report)
    await fs.mkdir(modsDir,{recursive:true})
    const current=await status(modsDir,spec)
    if(current==='ready'){await fs.rm(cache,{force:true});return {installed:false}}
    let backup,original
    if(allowRepair&&current==='invalid'){
        const matching=(await fs.readdir(modsDir)).find(name=>name.toLowerCase()===spec.fileName.toLowerCase())
        original=path.join(modsDir,matching||spec.fileName)
        const info=await fs.lstat(original)
        if(!info.isFile())throw new AutoModpackError('O arquivo do AutoModpack não é um arquivo regular. Confira sua pasta de mods.')
        const folder=path.join(path.dirname(modsDir),'repair-backups','automodpack-'+randomUUID())
        await fs.mkdir(folder,{recursive:true})
        backup=path.join(folder,path.basename(original))
        await fs.rename(original,backup)
    }else assertInstallable(current)
    try{
        // Same-volume hard link ensures an existing file is never overwritten.
        await fs.link(cache,path.join(modsDir,spec.fileName))
    }catch(error){
        if(backup){
            try{await fs.link(backup,original);await fs.rm(backup,{force:true})}catch{} // preserve backup if restore fails
        }
        if(error.code==='EEXIST'&&await status(modsDir,spec)==='ready')return {installed:false}
        throw new AutoModpackError('Não foi possível salvar o AutoModpack com segurança. Verifique a pasta de mods.')
    }
    await fs.rm(cache,{force:true}).catch(()=>{})
    return {installed:true,...(backup?{backup}:{})}
}
async function install(modsDir,spec,fetchFile=globalThis.fetch,options={}) {
    return runInstall(modsDir,spec,fetchFile,options,false)
}
async function repair(modsDir,spec,fetchFile=globalThis.fetch,options={}) {
    return runInstall(modsDir,spec,fetchFile,options,true)
}
module.exports={AutoModpackError,status,install,repair,validateSpec}
