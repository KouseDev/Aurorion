const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const run = promisify(execFile)
const java = require('./managedJava')
const official = require('./officiallauncher')
const automodpack = require('./automodpack')
const serverList = require('./serverlist')
const performance = require('./performance')

const PROFILE_NAMES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json']
const PROFILE_ID = '8b0f69d95ce2476aa7bf8fdf0462f290'
const err = message => new java.PreparationError(message)
const VERSION_ID = server => 'neoforge-' + server.neoForgeVersion
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
async function fileExists(file) {
    try { return (await fs.lstat(file)).isFile() } catch (error) {
        if (error.code === 'ENOENT') return false
        throw error
    }
}
async function profileFiles(minecraftDir) {
    const result = []
    for (const name of PROFILE_NAMES) {
        const file = path.join(minecraftDir, name)
        try {
            const stat = await fs.lstat(file)
            if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw err('Arquivo de instalações inválido. Abra e feche o Minecraft Launcher oficial.')
            result.push(file)
        } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    return result
}
function parseProfile(raw) {
    try {
        const data = JSON.parse(raw)
        if (isObject(data) && !Object.hasOwn(data, 'profiles')) data.profiles = {}
        if (isObject(data) && isObject(data.profiles)) return data
    } catch {}
    throw err('Não foi possível ler as instalações do Minecraft Launcher. Abra e feche o launcher oficial antes de tentar novamente.')
}
function pathKey(value) {
    return typeof value === 'string' ? path.resolve(value).replace(/\\/g, '/').toLowerCase() : ''
}
function updateProfile(data, dirs, server, javaExe, now = new Date().toISOString(), settings = performance.validate()) {
    // Existing profiles and opaque non-profile properties stay untouched.
    let key = Object.keys(data.profiles).find(k => k === PROFILE_ID && isObject(data.profiles[k]) && pathKey(data.profiles[k].gameDir) === pathKey(dirs.game))
    if (!key) key = Object.keys(data.profiles).find(k => {
        const profile = data.profiles[k]
        return isObject(profile) && profile.name === 'Aurorion' && pathKey(profile.gameDir) === pathKey(dirs.game)
    })
    if (!key) {
        key = Object.hasOwn(data.profiles, PROFILE_ID) ? randomUUID().replace(/-/g, '') : PROFILE_ID
    }
    const previous = isObject(data.profiles[key]) ? data.profiles[key] : {}
    const profile = { ...previous, name: 'Aurorion', type: 'custom', lastVersionId: VERSION_ID(server),
        gameDir: dirs.game, javaDir: path.join(path.dirname(javaExe), 'javaw.exe'),
        javaArgs: performance.memoryArgs(settings).join(' '),
        icon: previous.icon || 'Grass', created: previous.created || now, lastUsed: now }
    const resolution=performance.resolution(settings)
    if(resolution)profile.resolution=resolution
    else delete profile.resolution
    data.profiles[key] = profile
    // Set only the selected installation, never the selected account.
    data.selectedProfile = key
    return key
}
async function ensureProfiles(files, dirs, server, javaExe, settings) {
    for (const file of files) {
        const before = await fs.readFile(file, 'utf8')
        const data = parseProfile(before)
        updateProfile(data, dirs, server, javaExe, undefined, settings)
        const staging = file + '.aurorion-' + randomUUID() + '.tmp'
        try {
            await fs.writeFile(staging, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
            if (await fs.readFile(file, 'utf8') !== before) throw err('O launcher oficial modificou as instalações. Feche-o e tente novamente.')
            await fs.rename(staging, file)
        } finally { await fs.rm(staging, { force: true }) }
    }
}
async function assertClosed(execute = run, appData = null, independent = false) {
    const { stdout } = await execute('tasklist.exe', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 })
    // Process image names only, not command lines or credentials.
    if (!independent && /^"(?:MinecraftLauncher(?:Beta)?|Minecraft|Minecraft\.Windows|MinecraftWindows)\.exe",/im.test(stdout)) {
        throw err('Feche o Minecraft Launcher (inclusive na bandeja do Windows) antes de atualizar seu perfil. Feche também o jogo se estiver aberto. Depois clique em Tentar novamente.')
    }
    if (appData && /^"(?:javaw|java)\.exe",/im.test(stdout)) {
        // Only compare executable locations for active Java processes, never command lines.
        const query = "Get-CimInstance Win32_Process -Filter \"Name='java.exe' OR Name='javaw.exe'\" | ForEach-Object { $_.ExecutablePath }"
        const result = await execute('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',query],{windowsHide:true,timeout:15000,maxBuffer:1024*1024})
        const runtime = pathKey(path.join(appData,'Aurorion','runtime'))+'/'
        if (result.stdout.split(/\r?\n/).some(line=>line.trim() && pathKey(line.trim()).startsWith(runtime))) {
            throw err('Feche o Minecraft do Aurorion antes de preparar os arquivos.')
        }
    }
}

async function installedVersion(minecraftDir, server) {
    if (!await official.detectNeoForge(minecraftDir, server)) return false
    const base = path.join(minecraftDir, 'versions', server.minecraftVersion)
    if (!await fileExists(path.join(base, server.minecraftVersion + '.jar'))) return false
    // Check the exact runtime libraries declared by the loader manifest. The official
    // installer downloads the processor outputs; no marker is accepted by itself.
    try {
        const id = VERSION_ID(server)
        const manifest = JSON.parse(await fs.readFile(path.join(minecraftDir, 'versions', id, id + '.json'), 'utf8'))
        if (!Array.isArray(manifest.libraries) || !manifest.libraries.length) return false
        for (const lib of manifest.libraries) {
            const artifact = lib.downloads?.artifact
            if (!artifact?.path) continue
            const parts = artifact.path.split('/')
            if (parts.some(p => !p || p === '.' || p === '..' || /[\\:]/.test(p))) return false
            const file = path.join(minecraftDir, 'libraries', ...parts)
            const stat = await fs.lstat(file)
            if (!stat.isFile() || stat.size === 0 || (artifact.size > 0 && stat.size !== artifact.size)) return false
        }
        if (server.neoForgeVersion === '21.1.250') {
            const outputs = [
                'net/neoforged/neoforge/21.1.250/neoforge-21.1.250-client.jar',
                'net/minecraft/client/1.21.1-20240808.144430/client-1.21.1-20240808.144430-extra.jar'
            ]
            for (const rel of outputs) if (!await fileExists(path.join(minecraftDir,'libraries',...rel.split('/')))) return false
        }
        return true
    } catch { return false }
}
async function ensureNeoForge(dirs, server, spec, javaExe, report, options = {}) {
    if (!options.force && await installedVersion(dirs.minecraft, server)) return false
    const url = official.installerUrl(server.neoForgeVersion)
    if (spec.version !== server.neoForgeVersion) throw err('Versão NeoForge incompatível.')
    const cache = path.join(dirs.runtime,'downloads','neoforge-'+spec.sha256+'.jar')
    await java.downloadArchive(cache,url,spec.size,spec.sha256,{
        fetchFile:options.fetchFile||fetch,
        allowed:candidate=>candidate.toString()===url,
        report:(percent,stats)=>report('Baixando instalador NeoForge...',percent,stats)
    })
    const tmp=await fs.mkdtemp(path.join(dirs.runtime,'.neoforge-'))
    try {
        const installer=path.join(tmp,'neoforge-installer.jar')
        await fs.copyFile(cache,installer)
        report('Instalando Minecraft e NeoForge. Isso pode demorar alguns minutos...', null)
        try {
            await (options.run || run)(javaExe, ['-Djava.awt.headless=true', '-jar', installer, '--installClient', dirs.minecraft], {
                cwd: tmp, windowsHide: true, timeout: 12 * 60 * 1000, maxBuffer: 16 * 1024 * 1024
            })
        } catch { throw err('O instalador NeoForge não concluiu. Verifique a conexão e tente novamente.') }
        if (!await official.detectNeoForge(dirs.minecraft, server)) throw err('O NeoForge terminou sem criar a versão esperada.')
        // Some files may still be downloaded by the official launcher on first play.
        // Require the vanilla jar and loader manifest rather than claiming game execution.
        if (!await fileExists(path.join(dirs.minecraft, 'versions', server.minecraftVersion, server.minecraftVersion + '.jar'))) {
            throw err('O instalador não confirmou os arquivos do Minecraft. Tente novamente.')
        }
        await fs.rm(cache,{force:true}).catch(()=>{})
        return true
    } finally { await fs.rm(tmp, { recursive: true, force: true }) }
}

async function prepareGame(appData, config, report = () => {}, options = {}) {
    const dirs = { ...official.getDirectories(appData), runtime: path.join(appData, 'Aurorion', 'runtime') }
    const checkClosed = options.checkClosed || (() => assertClosed(run, appData))
    const progress = (stage, message, percent = null, download = null) => report({ stage, message, percent, download })
    progress(0, 'Verificando a instalação do Minecraft Launcher...')
    const settings = options.settings || await performance.read(appData)
    let files = await profileFiles(dirs.minecraft)
    if (!files.length) return { ok: false, needsLauncher: true, message: 'Abra o Minecraft Launcher oficial uma vez, entre na sua conta e feche-o. Depois clique em Tentar novamente. Não precisa criar o perfil.' }
    await checkClosed()
    for (const file of files) parseProfile(await fs.readFile(file, 'utf8'))
    progress(1, 'Procurando Java 21...')
    const javaExe = await (options.ensureJava || java.ensureJava)(dirs.runtime, (message, percent, stats) => progress(1, message, percent, stats))
    progress(2, 'Verificando Minecraft e NeoForge...')
    await checkClosed()
    await (options.ensureNeoForge || ensureNeoForge)(dirs, config.server, config.neoForgeInstaller, javaExe, (message, percent, stats) => progress(2, message, percent, stats))
    progress(3, 'Configurando o perfil Aurorion...')
    await checkClosed()
    files = await profileFiles(dirs.minecraft)
    if (!files.length) throw err('O Minecraft Launcher não está configurado. Abra-o uma vez e tente novamente.')
    await fs.mkdir(dirs.game, { recursive: true })
    // Install mod and multiplayer list before selecting the profile, so a partial
    // preparation never advertises a ready-to-play installation.
    progress(4, 'Verificando e instalando AutoModpack...')
    await (options.installMod || automodpack.install)(dirs.mods, config.autoModpack, undefined,{report:(percent,stats)=>progress(4,'Baixando AutoModpack...',percent,stats)})
    progress(5, 'Salvando o servidor e o perfil Aurorion...')
    await checkClosed()
    await (options.ensureServer || serverList.ensureServer)(dirs.game, config.server)
    await performance.graphics(dirs.game, settings)
    await ensureProfiles(files, dirs, config.server, javaExe, settings)
    progress(6, 'Aurorion preparado!')
    return { ok: true, message: 'Perfil Aurorion preparado. Selecione-o no Minecraft Launcher oficial e clique em Jogar.' }
}
module.exports = { prepareGame, profileFiles, updateProfile, ensureProfiles, assertClosed, installedVersion, ensureNeoForge }
