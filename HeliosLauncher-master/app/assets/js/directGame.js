// Independent Minecraft 1.21.1 installation and NeoForge launch planning.
// No account data is obtained from, or written to, the official launcher.
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const downloadsManager = require('./downloadManager')
const { spawn } = require('node:child_process')
const { PreparationError, ensureJava } = require('./managedJava')
const { ensureNeoForge, assertClosed } = require('./prepareGame')
const { install, repair:repairModpack } = require('./automodpack')
const { ensureServer } = require('./serverlist')
const performance = require('./performance')
const startup = require('./gameStartup')
const fail = message => new PreparationError(message)
const manifestUrl = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const origins = new Set(['https://piston-meta.mojang.com','https://piston-data.mojang.com','https://launchermeta.mojang.com','https://launcher.mojang.com','https://libraries.minecraft.net','https://resources.download.minecraft.net','https://maven.neoforged.net'])
const sha1 = /^[a-f0-9]{40}$/
const directDirs = appData => {
    const root = path.join(appData, 'Aurorion')
    const game = path.join(root,'game')
    return { minecraft:path.join(root,'minecraft'), runtime:path.join(root,'runtime'), game, mods:path.join(game,'mods') }
}
function safePath(root, relative) {
    if (typeof relative !== 'string' || relative.split('/').some(part => !part || part === '.' || part === '..' || /[\\:*?"<>|\x00-\x1f]/.test(part) || /[ .]$/.test(part))) throw fail('Caminho inválido no manifesto.')
    return path.join(root,...relative.split('/'))
}
function source(url) {
    const parsed = new URL(url)
    if (!origins.has(parsed.origin) || parsed.username || parsed.password) throw fail('Origem não permitida no manifesto.')
    return parsed.toString()
}
async function verified(file,spec) {
    if (!sha1.test(spec.sha1) || !Number.isSafeInteger(spec.size) || spec.size<0 || spec.size>128*1024**2) throw fail('Metadados de arquivo inválidos.')
    return downloadsManager.verified(file,spec)
}
async function download(file,descriptor,fetchFile=fetch,options={}) {
    try {
        await downloadsManager.transferFile(file,descriptor,{fetchFile,allowed:url=>origins.has(url.origin),...options})
        return file
    } catch(error) {
        if(error instanceof downloadsManager.DownloadError)throw fail(error.message)
        throw error
    }
}
async function downloadSingle(file,descriptor,fetchFile,report) {
    const meter=downloadsManager.meter(descriptor.size,report)
    return download(file,descriptor,fetchFile,{report:(loaded,delta,force)=>meter(file,loaded,delta,force)})
}
async function downloadBatch(entries,fetchFile,report,concurrency=4) {
    const missing=[]
    let checked=0,lastCheck=0
    await pool(entries,async ([file,spec])=>{
        if(!await verified(file,spec))missing.push([file,spec])
        checked++
        if(Date.now()-lastCheck>=350||checked===entries.length){lastCheck=Date.now();report(Math.floor(checked*100/entries.length),null)}
    },()=>{},Math.min(3,concurrency))
    if(!missing.length)return {checked:entries.length,repaired:0}
    const total=missing.reduce((sum,[,spec])=>sum+spec.size,0)
    const update=downloadsManager.meter(total,stats=>report(stats.percent,stats))
    await pool(missing,([file,spec])=>download(file,spec,fetchFile,{skipVerified:true,report:(loaded,delta)=>update(file,loaded,delta)}),()=>{},concurrency)
    update(missing[0][0],missing[0][1].size,0,true)
    return {checked:entries.length,repaired:missing.length}
}
async function jsonResponse(url,fetchFile) {
    const response = await fetchFile(source(url),{redirect:'error',signal:AbortSignal.timeout(30000)})
    if (!response.ok) throw fail('Não foi possível consultar o manifesto do Minecraft.')
    return response.json()
}
async function pool(items, work, report = () => {}, concurrency=4) {
    let index = 0, done = 0, failure
    await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async () => {
        while (!failure && index < items.length) {
            const next = items[index++]
            try { await work(next); report(Math.floor(++done * 100 / items.length)) }
            catch (error) { failure = error }
        }
    }))
    if (failure) throw failure
}
// Mojang rules use last matching rule; optional features default to false.
function allowed(rules, context = { os:'windows', arch:'x64', version:require('node:os').release(), features:{} }) {
    if (!rules) return true
    let result = false
    for (const rule of rules) {
        const o = rule.os
        if (o?.name && o.name !== context.os) continue
        if (o?.arch && o.arch !== context.arch && !(o.arch === 'amd64' && context.arch === 'x64')) continue
        if (o?.version && !new RegExp(o.version).test(context.version || '')) continue
        if (rule.features && !Object.entries(rule.features).every(([key,value]) => (context.features?.[key] ?? false) === value)) continue
        result = rule.action === 'allow'
    }
    return result
}
function libraryKey(name) {
    const [group,artifact,,classifier=''] = name.split(':')
    return [group,artifact,classifier].join(':')
}
function selectedLibraries(vanilla, loader) {
    const map = new Map()
    for (const lib of [...vanilla.libraries,...loader.libraries]) {
        if (!allowed(lib.rules)) continue
        if (/natives-windows-(?:arm64|x86)(?:$|:)/.test(lib.name)) continue
        if (/natives-(?:linux|macos|osx)/.test(lib.name)) continue
        map.set(libraryKey(lib.name),lib)
    }
    return [...map.values()]
}
const loaderDigest = '25c317b119dc382005626907561a681dead9483a7476643fe2197ab30d3d6207'
function validateLoader(loader, version) {
    if (loader.id !== 'neoforge-'+version || loader.inheritsFrom !== '1.21.1' || createHash('sha256').update(JSON.stringify(loader)).digest('hex') !== loaderDigest) {
        throw fail('Manifesto NeoForge não corresponde ao instalador verificado.')
    }
}
async function readJson(file) { return JSON.parse(await fs.readFile(file,'utf8')) }
function generatedPaths(root) {
    const libRoot=path.join(root,'libraries')
    return [
        'net/neoforged/neoforge/21.1.250/neoforge-21.1.250-client.jar',
        'net/minecraft/client/1.21.1-20240808.144430/client-1.21.1-20240808.144430-extra.jar'
    ].map(rel=>safePath(libRoot,rel))
}
const digestFile=root=>path.join(root,'aurorion-generated.json')
async function saveGeneratedHashes(root,files) {
    const hashes={}
    for(const file of files)hashes[path.relative(root,file)]=await downloadsManager.hashFile(file)
    await performance.writeAtomic(digestFile(root),JSON.stringify(hashes,null,2))
}
// Only the private installation is repaired; never touch .minecraft, worlds or
// arbitrary mod files. A legacy installation without a baseline is regenerated
// once, using the pinned official NeoForge installer. Run before every launch.
async function quarantineDamagedLoader(root,manifest,version,files) {
    let baseline={}
    try {baseline=await readJson(digestFile(root))}catch{}
    const bad=[]
    try {validateLoader(await readJson(manifest),version)}catch(error){if(error.code!=='ENOENT')bad.push(manifest)}
    for(const file of files){
        try{
            const st=await fs.lstat(file)
            const expected=baseline?.[path.relative(root,file)]
            if(!st.isFile()||!expected||await downloadsManager.hashFile(file)!==expected)bad.push(file)
        }catch(error){if(error.code!=='ENOENT')throw error}
    }
    if(!bad.length)return false
    const backup=path.join(root,'repair-backups',randomUUID())
    for(const file of bad){
        const target=path.join(backup,path.relative(root,file))
        await fs.mkdir(path.dirname(target),{recursive:true})
        try {await fs.rename(file,target)}catch(error){if(error.code!=='ENOENT')throw error}
    }
    return true
}
async function prepareIndependent(appData,config,report = () => {},deps = {}) {
    const dirs = directDirs(appData)
    if (!deps.checkClosed && process.platform === 'win32') await assertClosed(undefined,appData,true)
    else if (deps.checkClosed) await deps.checkClosed()
    const settings = deps.settings || await performance.read(appData)
    const fetchFile = deps.fetchFile || fetch
    const progress = (stage,message,percent=null,download=null) => report({stage,message,percent,download})
    const version = config.server.minecraftVersion
    if (version !== '1.21.1' || config.server.neoForgeVersion !== '21.1.250') throw fail('Versão do jogo incompatível.')
    await fs.mkdir(dirs.minecraft,{recursive:true})
    await fs.mkdir(path.join(dirs.game,'quickPlay'),{recursive:true})
    progress(0,'Preparando a instalação...')
    progress(1,'Verificando Java 21...')
    const javaExe = await (deps.ensureJava || ensureJava)(dirs.runtime,(msg,percent,stats) => progress(1,msg,percent,stats))
    progress(2,'Verificando Minecraft...')
    const list = await jsonResponse(manifestUrl,fetchFile)
    const item = list.versions.find(v => v.id === version)
    if (!item || !sha1.test(item.sha1)) throw fail('Versão Minecraft indisponível.')
    // Mojang's version catalog provides SHA-1 but not the manifest byte count.
    const response = await fetchFile(source(item.url),{redirect:'error',signal:AbortSignal.timeout(30000)})
    if (!response.ok) throw fail('Não foi possível baixar o manifesto.')
    const buf = Buffer.from(await response.arrayBuffer())
    if (buf.length > 2*1024*1024 || createHash('sha1').update(buf).digest('hex') !== item.sha1) throw fail('Manifesto do Minecraft inválido.')
    const vanilla = JSON.parse(buf)
    if (vanilla.id !== version || vanilla.javaVersion.majorVersion !== 21) throw fail('Versão Minecraft incorreta.')
    const baseDir = path.join(dirs.minecraft,'versions',version)
    const manifestFile=path.join(baseDir,version+'.json')
    const manifestInfo=await fs.lstat(manifestFile).catch(()=>null)
    const cachedManifest=manifestInfo?.isFile()&&manifestInfo.size===buf.length?await fs.readFile(manifestFile).catch(()=>null):null
    if(!cachedManifest?.equals(buf))await performance.writeAtomic(manifestFile,buf)
    await downloadSingle(path.join(baseDir,version+'.jar'),vanilla.downloads.client,fetchFile,stats=>progress(2,'Baixando Minecraft...',stats.percent,stats))
    // The installer expects a profile file. This is a synthetic file in our own
    // directory, never an account or profile from .minecraft.
    const privateProfile = path.join(dirs.minecraft,'launcher_profiles.json')
    try { await fs.writeFile(privateProfile,JSON.stringify({profiles:{},version:3}),{flag:'wx'}) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    const id = 'neoforge-'+config.server.neoForgeVersion
    const loaderPath=path.join(dirs.minecraft,'versions',id,id+'.json')
    const generated=generatedPaths(dirs.minecraft)
    const force=await quarantineDamagedLoader(dirs.minecraft,loaderPath,config.server.neoForgeVersion,generated)
    const installed=await (deps.ensureNeoForge || ensureNeoForge)(dirs,config.server,config.neoForgeInstaller,javaExe,(msg,percentage,stats)=>progress(2,msg,percentage,stats),{force})
    const loader = await readJson(loaderPath)
    validateLoader(loader,config.server.neoForgeVersion)
    progress(3,'Verificando bibliotecas e recursos do jogo...',0)
    const libRoot = path.join(dirs.minecraft,'libraries')
    const libraries = selectedLibraries(vanilla,loader)
    const downloads = new Map()
    const nativeFiles = []
    const classpath = []
    for (const lib of libraries) {
        const artifact = lib.downloads?.artifact
        if (artifact) {
            const file = safePath(libRoot,artifact.path)
            downloads.set(file,artifact)
            // Modern LWJGL natives are included on the classpath and self-extract.
            classpath.push(file)
            if (/natives-windows(?:$|:)/.test(lib.name)) nativeFiles.push(file)
        }
        if (lib.natives?.windows) {
            const native = lib.downloads.classifiers[lib.natives.windows.replace('${arch}','64')]
            const file = safePath(libRoot,native.path)
            downloads.set(file,native)
            nativeFiles.push(file)
        }
    }
    const assets = path.join(dirs.minecraft,'assets')
    const assetIndex = safePath(path.join(assets,'indexes'),vanilla.assetIndex.id+'.json')
    await downloadSingle(assetIndex,vanilla.assetIndex,fetchFile,stats=>progress(3,'Verificando recursos...',stats.percent,stats))
    const index = await readJson(assetIndex)
    for (const {hash,size} of Object.values(index.objects)) {
        if (!sha1.test(hash)) throw fail('Índice de recursos inválido.')
        const rel = hash.slice(0,2)+'/'+hash
        downloads.set(safePath(path.join(assets,'objects'),rel),{sha1:hash,size,url:'https://resources.download.minecraft.net/'+rel})
    }
    let logConfig
    if (vanilla.logging?.client) {
        const f = vanilla.logging.client.file
        logConfig = safePath(path.join(assets,'log_configs'),f.id)
        downloads.set(logConfig,f)
    }
    const repaired=await downloadBatch([...downloads],fetchFile,(p,stats)=>progress(3,stats?'Baixando arquivos do jogo...':'Verificando bibliotecas e recursos...',p,stats),performance.downloadConcurrency(settings))
    const natives = path.join(dirs.minecraft,'natives',version)
    await fs.mkdir(natives,{recursive:true})
    const nativeNames=new Set()
    for (const file of nativeFiles) {
        const AdmZip = require('adm-zip')
        const entries=new AdmZip(file).getEntries()
        if(entries.length>10000)throw fail('Pacote de bibliotecas nativas inválido.')
        for (const entry of entries) {
            if (entry.isDirectory || !/\.dll$/i.test(entry.entryName)) continue
            const name = entry.entryName.split('/').at(-1)
            if(((entry.header.attr>>>16)&0xf000)===0xa000 || !/^[a-z0-9_.-]+\.dll$/i.test(name) || !Number.isSafeInteger(entry.header.size) || entry.header.size<1 || entry.header.size>64*1024**2)throw fail('Biblioteca nativa inválida.')
            const key=name.toLowerCase()
            if(nativeNames.has(key))throw fail('Biblioteca nativa duplicada.')
            nativeNames.add(key)
            const data=entry.getData()
            if(data.length!==entry.header.size)throw fail('Tamanho inválido da biblioteca nativa.')
            const destination=safePath(natives,name)
            // Avoid rewriting intact DLLs on each launch; compare exact bytes.
            const info=await fs.lstat(destination).catch(()=>null)
            const current=info?.isFile()&&info.size===data.length?await fs.readFile(destination).catch(()=>null):null
            if(!current?.equals(data))await performance.writeAtomic(destination,data)
        }
    }
    // Forge 1.17+ loads the patched Minecraft via its own module resolver,
    // not the vanilla client JAR on the JVM classpath.
    for (const file of generated) {
        const st=await fs.lstat(file).catch(()=>null)
        if(!st?.isFile() || st.size===0)throw fail('NeoForge não gerou os arquivos necessários. Tente reparar a instalação.')
    }
    if(installed)await saveGeneratedHashes(dirs.minecraft,generated)
    progress(4,'Verificando AutoModpack...')
    await (deps.installMod || (deps.repair?repairModpack:install))(dirs.mods,config.autoModpack,undefined,{report:(p,stats)=>progress(4,'Baixando AutoModpack...',p,stats)})
    progress(5,'Preparando servidor e desempenho...')
    await (deps.ensureServer || ensureServer)(dirs.game,config.server)
    await performance.graphics(dirs.game,settings)
    progress(6,'Arquivos verificados com sucesso.')
    return {dirs,settings,javaExe,vanilla,loader,classpath,natives,assets,logConfig,repaired}
}
function expandArgs(args, variables, context) {
    return args.flatMap(arg => typeof arg === 'string' ? [arg] : allowed(arg.rules,context) ? [].concat(arg.value) : [])
        .map(arg => arg.replace(/\$\{([^}]+)\}/g,(_,key) => {
            if (!Object.hasOwn(variables,key)) throw fail('Argumento não suportado: '+key)
            return variables[key]
        }))
}
// This contract must be satisfied only by the future verified Microsoft/Xbox/
// Minecraft profile service in the trusted main process. Never call from renderer.
function buildLaunchPlan(prepared,session,config) {
    if (!session || !/^[a-f0-9]{32}$/i.test(session.uuid) || !/^[A-Za-z0-9_]{1,16}$/.test(session.name) ||
        typeof session.accessToken !== 'string' || session.accessToken.length < 20 || /[\x00-\x20]/.test(session.accessToken) || !session.expiresAt || session.expiresAt <= Date.now()) throw fail('Uma sessão Minecraft válida é necessária para jogar.')
    const {dirs,settings,javaExe,vanilla,loader,classpath,natives,assets,logConfig} = prepared
    const variables = {
        auth_player_name:session.name, auth_uuid:session.uuid, auth_access_token:session.accessToken,
        auth_xuid:session.xuid || '', clientid:config.microsoftClientId, user_type:'msa',
        version_name:loader.id, version_type:'release', game_directory:dirs.game,
        assets_root:assets, assets_index_name:vanilla.assetIndex.id,
        natives_directory:natives, launcher_name:'Aurorion', launcher_version:require('../../../package.json').version,
        quickPlayPath:path.join(dirs.game,'quickPlay','log.json'), quickPlayMultiplayer:config.server.address,
        library_directory:path.join(dirs.minecraft,'libraries'), classpath_separator:';', classpath:classpath.join(';')
    }
    const size=performance.resolution(settings)
    if(size){variables.resolution_width=String(size.width);variables.resolution_height=String(size.height)}
    const context = {os:'windows',arch:'x64',version:require('node:os').release(),features:{has_quick_plays_support:true,is_quick_play_multiplayer:true,has_custom_resolution:!!size}}
    const jvm = [...performance.memoryArgs(settings),...expandArgs(vanilla.arguments.jvm.concat(loader.arguments.jvm),variables,context)]
    if (logConfig) jvm.push(vanilla.logging.client.argument.replace('${path}',logConfig))
    const game = expandArgs(vanilla.arguments.game.concat(loader.arguments.game),{...variables,quickPlayMultiplayer:config.server.address},context)
    if(size){if(!game.includes('--width'))game.push('--width',String(size.width));if(!game.includes('--height'))game.push('--height',String(size.height))}
    // New clients may declare the quick-play arg conditionally in the manifest.
    if (!game.includes('--quickPlayMultiplayer')) game.push('--quickPlayMultiplayer',config.server.address)
    return { javaExe,cwd:dirs.game,jvm,mainClass:loader.mainClass,game }
}
const quote = arg => '"'+arg.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"'
// JVM args can exceed the Windows command line maximum. Write only non-secret
// JVM args to an argfile. The access token is never written to that file or logs.
async function spawnGame(plan,spawnProcess = spawn,{report=()=>{},observeOptions={},onLateExit}={}) {
    const argFile = path.join(plan.cwd,'aurorion-jvm.args')
    await performance.writeAtomic(argFile,plan.jvm.map(quote).join('\n')+'\n')
    const previous=await startup.snapshot(startup.latest(plan.cwd)),started=Date.now()
    const exe = path.join(path.dirname(plan.javaExe),'javaw.exe')
    let child
    try{
        child=spawnProcess(exe,['@'+argFile,plan.mainClass,...plan.game],{cwd:plan.cwd,detached:true,stdio:'ignore',windowsHide:true})
        await new Promise((resolve,reject)=>{
            child.once('error',reject)
            child.once('spawn',resolve)
        })
    }catch{throw fail('Não foi possível iniciar o Java. Use Verificar e reparar.')}
    report({stage:6,message:'Minecraft carregando. Aguardando a inicialização…',percent:null})
    try{
        const result=await startup.observe(child,()=>startup.newLog(plan.cwd,previous,started),observeOptions)
        if(result.exited){
            const details=await startup.describeExit(plan.cwd,previous,started,result.code,result.signal)
            const error=fail(details.message)
            error.gameExit={cause:details.cause,exit:details.exit}
            throw error
        }
        if(onLateExit){
            child.once('exit',async(code,signal)=>{
                try{await onLateExit(await startup.describeExit(plan.cwd,previous,started,code,signal))}catch{}
            })
        }
        return {pid:child.pid,ready:result.ready}
    }finally{child.unref()}
}

module.exports = { directDirs, safePath, verified, download, allowed, selectedLibraries, prepareIndependent, expandArgs, buildLaunchPlan, spawnGame, validateLoader, downloadBatch, generatedPaths, saveGeneratedHashes, quarantineDamagedLoader }
