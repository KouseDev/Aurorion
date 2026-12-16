// Independent Minecraft 1.21.1 installation and NeoForge launch planning.
// No account data is obtained from, or written to, the official launcher.
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { createReadStream } = require('node:fs')
const { spawn } = require('node:child_process')
const { PreparationError, ensureJava } = require('./managedJava')
const { ensureNeoForge, assertClosed } = require('./prepareGame')
const { install } = require('./automodpack')
const { ensureServer } = require('./serverlist')
const performance = require('./performance')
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
async function verified(file, descriptor) {
    if (!sha1.test(descriptor.sha1) || !Number.isSafeInteger(descriptor.size) || descriptor.size < 0 || descriptor.size > 128 * 1024 ** 2) throw fail('Metadados de arquivo inválidos.')
    try {
        const stat = await fs.lstat(file)
        if (!stat.isFile() || stat.size !== descriptor.size) return false
        const hash = createHash('sha1')
        for await (const chunk of createReadStream(file)) hash.update(chunk)
        return hash.digest('hex') === descriptor.sha1
    } catch (error) { if (error.code !== 'ENOENT') throw error; return false }
}
async function download(file, descriptor, fetchFile = fetch) {
    if (await verified(file,descriptor)) return file
    const response = await fetchFile(source(descriptor.url),{ redirect:'error',signal:AbortSignal.timeout(120000) })
    if (!response.ok || !response.body) throw fail('Falha ao baixar arquivo oficial do Minecraft.')
    const hash = createHash('sha1')
    let count = 0
    await fs.mkdir(path.dirname(file),{recursive:true})
    const temp = file+'.'+randomUUID()+'.tmp'
    let handle
    try {
        handle = await fs.open(temp,'wx')
        for await (const chunk of response.body) {
            count += chunk.length
            if (count > descriptor.size) throw fail('Arquivo recebido maior que o manifesto.')
            hash.update(chunk)
            await handle.writeFile(chunk)
        }
        await handle.close(); handle = null
        if (count !== descriptor.size || hash.digest('hex') !== descriptor.sha1) throw fail('Arquivo Minecraft não passou na verificação de integridade.')
        await fs.rename(temp,file)
    } finally { if (handle) await handle.close(); await fs.rm(temp,{force:true}) }
    return file
}
async function jsonResponse(url,fetchFile) {
    const response = await fetchFile(source(url),{redirect:'error',signal:AbortSignal.timeout(30000)})
    if (!response.ok) throw fail('Não foi possível consultar o manifesto do Minecraft.')
    return response.json()
}
async function pool(items, work, report = () => {}) {
    let index = 0, done = 0, failure
    await Promise.all(Array.from({length:Math.min(6,items.length)},async () => {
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
async function prepareIndependent(appData,config,report = () => {},deps = {}) {
    const dirs = directDirs(appData)
    if (!deps.checkClosed && process.platform === 'win32') await assertClosed(undefined,appData,true)
    else if (deps.checkClosed) await deps.checkClosed()
    const settings = deps.settings || await performance.read(appData)
    const fetchFile = deps.fetchFile || fetch
    const progress = (stage,message,percent=null) => report({stage,message,percent})
    const version = config.server.minecraftVersion
    if (version !== '1.21.1' || config.server.neoForgeVersion !== '21.1.250') throw fail('Este motor foi preparado para Minecraft 1.21.1 e NeoForge 21.1.250.')
    await fs.mkdir(dirs.minecraft,{recursive:true})
    await fs.mkdir(path.join(dirs.game,'quickPlay'),{recursive:true})
    progress(0,'Preparando diretórios privados — sem launcher oficial.')
    progress(1,'Verificando Java 21...')
    const javaExe = await (deps.ensureJava || ensureJava)(dirs.runtime,(msg,percent) => progress(1,msg,percent))
    progress(2,'Consultando o manifesto oficial do Minecraft...')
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
    await performance.writeAtomic(path.join(baseDir,version+'.json'),buf)
    await download(path.join(baseDir,version+'.jar'),vanilla.downloads.client,fetchFile)
    // The installer expects a profile file. This is a synthetic file in our own
    // directory, never an account or profile from .minecraft.
    const privateProfile = path.join(dirs.minecraft,'launcher_profiles.json')
    try { await fs.writeFile(privateProfile,JSON.stringify({profiles:{},version:3}),{flag:'wx'}) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
    await (deps.ensureNeoForge || ensureNeoForge)(dirs,config.server,config.neoForgeInstaller,javaExe,(msg,percentage) => progress(2,msg,percentage))
    const id = 'neoforge-'+config.server.neoForgeVersion
    const loader = await readJson(path.join(dirs.minecraft,'versions',id,id+'.json'))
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
    await download(assetIndex,vanilla.assetIndex,fetchFile)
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
    await pool([...downloads],([file,spec])=>download(file,spec,fetchFile),p=>progress(3,'Verificando bibliotecas e recursos do jogo...',p))
    const natives = path.join(dirs.minecraft,'natives',version)
    await fs.mkdir(natives,{recursive:true})
    for (const file of nativeFiles) {
        const AdmZip = require('adm-zip')
        for (const entry of new AdmZip(file).getEntries()) {
            if (entry.isDirectory || !/\.dll$/i.test(entry.entryName)) continue
            const name = entry.entryName.split('/').at(-1)
            await performance.writeAtomic(safePath(natives,name),entry.getData())
        }
    }
    // Forge 1.17+ loads the patched Minecraft via its own module resolver,
    // not the vanilla client JAR on the JVM classpath.
    for (const p of [
        'net/neoforged/neoforge/21.1.250/neoforge-21.1.250-client.jar',
        'net/minecraft/client/1.21.1-20240808.144430/client-1.21.1-20240808.144430-extra.jar'
    ]) {
        const st = await fs.stat(safePath(libRoot,p)).catch(()=>null)
        if (!st?.isFile() || st.size === 0) throw fail('NeoForge não gerou os arquivos de execução necessários. Tente novamente.')
    }
    progress(4,'Verificando AutoModpack...')
    await (deps.installMod || install)(dirs.mods,config.autoModpack)
    progress(5,'Preparando servidor e desempenho...')
    await (deps.ensureServer || ensureServer)(dirs.game,config.server)
    await performance.graphics(dirs.game,settings)
    progress(6,'Arquivos do modo independente preparados.')
    return {dirs,settings,javaExe,vanilla,loader,classpath,natives,assets,logConfig}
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
        natives_directory:natives, launcher_name:'Aurorion', launcher_version:'0.3.0',
        quickPlayPath:path.join(dirs.game,'quickPlay','log.json'), quickPlayMultiplayer:config.server.address,
        library_directory:path.join(dirs.minecraft,'libraries'), classpath_separator:';', classpath:classpath.join(';')
    }
    const context = {os:'windows',arch:'x64',version:require('node:os').release(),features:{has_quick_plays_support:true,is_quick_play_multiplayer:true}}
    const jvm = [...performance.memoryArgs(settings),...expandArgs(vanilla.arguments.jvm.concat(loader.arguments.jvm),variables,context)]
    if (logConfig) jvm.push(vanilla.logging.client.argument.replace('${path}',logConfig))
    const game = expandArgs(vanilla.arguments.game.concat(loader.arguments.game),{...variables,quickPlayMultiplayer:config.server.address},context)
    // New clients may declare the quick-play arg conditionally in the manifest.
    if (!game.includes('--quickPlayMultiplayer')) game.push('--quickPlayMultiplayer',config.server.address)
    return { javaExe,cwd:dirs.game,jvm,mainClass:loader.mainClass,game }
}
const quote = arg => '"'+arg.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"'
// JVM args can exceed the Windows command line maximum. Write only non-secret
// JVM args to an argfile. The access token is never written to that file or logs.
async function spawnGame(plan,spawnProcess = spawn) {
    const argFile = path.join(plan.cwd,'aurorion-jvm.args')
    await performance.writeAtomic(argFile,plan.jvm.map(quote).join('\n')+'\n')
    const exe = path.join(path.dirname(plan.javaExe),'javaw.exe')
    const child = spawnProcess(exe,['@'+argFile,plan.mainClass,...plan.game],{cwd:plan.cwd,detached:true,stdio:'ignore',windowsHide:true})
    await new Promise((resolve,reject)=>{
        child.once('error',reject)
        child.once('spawn',resolve)
    })
    // Grace period catches immediate JVM startup failures. Later crashes remain
    // available in Minecraft's own logs/crash-reports directory.
    await new Promise((resolve,reject)=>{
        const timer = setTimeout(()=>{child.removeListener('exit',early);resolve()},7000)
        function early(code) {clearTimeout(timer);reject(fail('Minecraft encerrou durante a inicialização (código '+code+').'))}
        child.once('exit',early)
        if (child.exitCode !== null) early(child.exitCode)
    })
    child.unref()
    return child.pid
}
module.exports = { directDirs, safePath, verified, download, allowed, selectedLibraries, prepareIndependent, expandArgs, buildLaunchPlan, spawnGame, validateLoader }
