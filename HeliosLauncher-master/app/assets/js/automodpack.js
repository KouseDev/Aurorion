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

async function status(modsDir, spec) {
    validateSpec(spec)
    let entries
    try {
        entries = await fs.readdir(modsDir)
    } catch (error) {
        if (error.code === 'ENOENT') return 'missing'
        throw error
    }
    // Never delete or replace existing mods. Avoid known duplicate AutoModpack filenames.
    const matches = entries.filter(name => /^auto[-_ ]?modpack(?:[-_. ].*)?\.jar$/i.test(name))
    if (!matches.length) return 'missing'
    if (matches.length !== 1 || matches[0].toLowerCase() !== spec.fileName.toLowerCase()) return 'conflict'
    const file = path.join(modsDir, matches[0])
    const info = await fs.lstat(file)
    if (!info.isFile() || info.size !== spec.size) return 'invalid'
    return await manager.hashFile(file) === spec.sha256 ? 'ready' : 'invalid'
}

function assertInstallable(state) {
    if (state === 'conflict') {
        throw new AutoModpackError('Há outra versão ou uma cópia duplicada do AutoModpack na pasta de mods. Mova-a para um backup antes de continuar.')
    }
    if (state === 'invalid') {
        throw new AutoModpackError('O AutoModpack existente não corresponde ao arquivo oficial. Mova-o para um backup e tente novamente.')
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
