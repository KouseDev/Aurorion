const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const os = require('node:os')
const downloads = require('./downloadManager')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const execute = promisify(execFile)
const ASSETS = 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse'
const MAX_ZIP = 320 * 1024 * 1024
const MAX_ENTRY = 320 * 1024 * 1024

class PreparationError extends Error {}
const fail = message => new PreparationError(message)

// The archive is streamed to disk; a partial survives interrupted connections.
async function downloadArchive(target,url,size,sha256,{fetchFile=fetch,allowed,report=()=>{},retries=1}={}) {
    if (!Number.isSafeInteger(size) || size<1 || size>MAX_ZIP || !/^[a-f0-9]{64}$/i.test(sha256)) throw fail('Metadados de download inválidos.')
    const update=downloads.meter(size,stats=>report(stats.percent,stats))
    try {
        await downloads.transferFile(target,{url,size,sha256},{fetchFile,allowed,redirects:true,timeout:10*60*1000,retries,
            report:(loaded,delta,force)=>update(target,loaded,delta,force)})
        return target
    } catch(error) {
        if(error instanceof downloads.DownloadError)throw fail(error.message)
        throw error
    }
}
// Compatibility helper for the small-buffer callers/tests; installation uses the file API.
async function downloadVerified(url,size,sha256,options) {
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-verified-'))
    try {const file=await downloadArchive(path.join(dir,'file'),url,size,sha256,options);return await fs.readFile(file)}
    finally {await fs.rm(dir,{recursive:true,force:true})}
}

function selectJavaAsset(assets) {
    if (!Array.isArray(assets)) throw fail('A Adoptium não retornou um download válido.')
    for (const item of assets) {
        const b = item?.binary, p = b?.package
        if (!b || !p || b.architecture !== 'x64' || b.os !== 'windows' || b.image_type !== 'jdk' || b.jvm_impl !== 'hotspot') continue
        if (!/^OpenJDK21U-jdk_x64_windows_hotspot_[0-9.+_b-]+\.zip$/.test(p.name)) continue
        const url = new URL(p.link)
        if (!javaReleaseURL(url) || decodeURIComponent(url.pathname.split('/').at(-1)) !== p.name) continue
        if (!/^[a-f0-9]{64}$/i.test(p.checksum) || !Number.isSafeInteger(p.size) || p.size < 1 || p.size > MAX_ZIP) continue
        return { url: url.toString(), size: p.size, sha256: p.checksum }
    }
    throw fail('Não encontrei o Java 21 x64 oficial.')
}
function javaReleaseURL(url) {
    return url.origin === 'https://github.com' && url.pathname.startsWith('/adoptium/temurin21-binaries/releases/download/')
}
function javaDownloadURL(url) {
    return javaReleaseURL(url) || ['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com'].includes(url.origin)
}
async function javaValid(root, run = execute) {
    try {
        const exe = path.join(root, 'bin', 'java.exe')
        const gui = path.join(root, 'bin', 'javaw.exe')
        if (!(await fs.lstat(exe)).isFile() || !(await fs.lstat(gui)).isFile()) return false
        const result = await run(exe, ['-XshowSettings:properties', '-version'], { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 })
        const output = result.stdout + '\n' + result.stderr
        return /java\.specification\.version\s*=\s*21\b/.test(output) && /os\.arch\s*=\s*(amd64|x86_64)\b/i.test(output)
    } catch { return false }
}

async function extractJava(zipFile, staging) {
    const AdmZip = require('adm-zip')
    const entries = new AdmZip(zipFile).getEntries()
    if (!entries.length || entries.length > 20000) throw fail('Pacote Java inválido.')
    let root = null, expanded = 0
    const seen = new Set()
    for (const entry of entries) {
        const name = entry.entryName.replace(/\/$/, '')
        const parts = name.split('/')
        if (!name || parts.some(part => !part || part === '.' || part === '..' || /[\\:*?"<>|\x00-\x1f]/.test(part) || /[ .]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) throw fail('Caminho inseguro no pacote Java.')
        if (!root) root = parts[0]
        if (parts[0] !== root || !/^jdk-21(?:[.+-]|$)/.test(root)) throw fail('Estrutura inesperada do pacote Java.')
        if (((entry.header.attr >>> 16) & 0xf000) === 0xa000) throw fail('Links simbólicos não são permitidos no pacote Java.')
        if (seen.has(name.toLowerCase())) throw fail('Entrada duplicada no pacote Java.')
        seen.add(name.toLowerCase())
        if(!Number.isSafeInteger(entry.header.size)||entry.header.size<0||entry.header.size>MAX_ENTRY)throw fail('Entrada do pacote Java excedeu o limite.')
        expanded += entry.header.size
        if (expanded > 1024 * 1024 * 1024) throw fail('O pacote Java excedeu o limite de tamanho.')
    }
    for (const entry of entries) {
        const file = path.join(staging, ...entry.entryName.replace(/\/$/, '').split('/'))
        if (entry.isDirectory) await fs.mkdir(file, { recursive: true })
        else {
            await fs.mkdir(path.dirname(file), { recursive: true })
            const data=entry.getData()
            if(data.length!==entry.header.size)throw fail('Tamanho inválido no pacote Java.')
            await fs.writeFile(file, data, { flag: 'wx' })
        }
    }
    return path.join(staging, root)
}
async function ensureJava(root, report = () => {}, options = {}) {
    const target = path.join(root, 'java21')
    const run = options.run || execute
    if (await javaValid(target, run)) return path.join(target, 'bin', 'java.exe')
    const fetchFile = options.fetchFile || fetch
    const metadata = await fetchFile(ASSETS, { redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!metadata.ok) throw fail('Não foi possível consultar o Java 21 oficial.')
    const asset = selectJavaAsset(await metadata.json())
    report('Baixando Java 21...', 0)
    const zip = path.join(root,'downloads','java21-'+asset.sha256+'.zip')
    await downloadArchive(zip,asset.url,asset.size,asset.sha256,{fetchFile,allowed:javaDownloadURL,report:(percent,stats)=>report('Baixando Java 21...',percent,stats)})
    report('Verificando e instalando Java...', null)
    await fs.mkdir(root, { recursive: true })
    const staging = await fs.mkdtemp(path.join(root, '.java-'))
    try {
        const extracted = await extractJava(zip, staging)
        if (!await javaValid(extracted, run)) throw fail('O Java baixado não passou na verificação de versão.')
        try {
            await fs.lstat(target)
            await fs.rename(target, target + '-backup-' + randomUUID())
        } catch (error) { if (error.code !== 'ENOENT') throw error }
        await fs.rename(extracted, target)
        await fs.rm(zip,{force:true}).catch(()=>{})
        return path.join(target, 'bin', 'java.exe')
    } finally { await fs.rm(staging, { recursive: true, force: true }) }
}
module.exports = { PreparationError, downloadArchive, downloadVerified, selectJavaAsset, javaDownloadURL, javaValid, ensureJava, extractJava }
