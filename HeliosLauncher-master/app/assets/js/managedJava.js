const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const execute = promisify(execFile)
const ASSETS = 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse'
const MAX_ZIP = 320 * 1024 * 1024

class PreparationError extends Error {}
const fail = message => new PreparationError(message)

async function downloadVerified(url, size, sha256, { fetchFile = fetch, allowed, report = () => {} } = {}) {
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_ZIP || !/^[a-f0-9]{64}$/i.test(sha256)) throw fail('Metadados de download inválidos.')
    let next = new URL(url)
    let response
    const signal = AbortSignal.timeout(10 * 60 * 1000)
    for (let redirects = 0; redirects < 5; redirects++) {
        if (next.protocol !== 'https:' || next.username || next.password || !allowed(next)) throw fail('Origem do download não permitida.')
        response = await fetchFile(next.toString(), { redirect: 'manual', signal })
        if (![301, 302, 303, 307, 308].includes(response.status)) break
        const target = response.headers.get('location')
        if (!target) throw fail('Redirecionamento inválido.')
        if (response.body) await response.body.cancel()
        next = new URL(target, next)
    }
    if (!response?.ok || !response.body) throw fail('O download oficial falhou. Tente novamente.')
    const chunks = []
    const hash = createHash('sha256')
    let received = 0, last = -1
    for await (const chunk of response.body) {
        received += chunk.length
        if (received > size) throw fail('O tamanho recebido não corresponde ao arquivo oficial.')
        const buffer = Buffer.from(chunk)
        hash.update(buffer)
        chunks.push(buffer)
        const percent = Math.floor(received * 100 / size)
        if (percent !== last) { last = percent; report(percent) }
    }
    if (received !== size || hash.digest('hex') !== sha256.toLowerCase()) throw fail('Falha na verificação SHA-256. Nenhum arquivo foi executado.')
    return Buffer.concat(chunks, received)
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

async function extractJava(zipBytes, staging) {
    const AdmZip = require('adm-zip')
    const entries = new AdmZip(zipBytes).getEntries()
    if (!entries.length || entries.length > 20000) throw fail('Pacote Java inválido.')
    let root = null, expanded = 0
    const seen = new Set()
    for (const entry of entries) {
        const name = entry.entryName.replace(/\/$/, '')
        const parts = name.split('/')
        if (!name || parts.some(part => !part || part === '.' || part === '..' || /[\\:*?"<>|\x00-\x1f]/.test(part) || /[ .]$/.test(part))) throw fail('Caminho inseguro no pacote Java.')
        if (!root) root = parts[0]
        if (parts[0] !== root || !/^jdk-21(?:[.+-]|$)/.test(root)) throw fail('Estrutura inesperada do pacote Java.')
        if (((entry.header.attr >>> 16) & 0xf000) === 0xa000) throw fail('Links simbólicos não são permitidos no pacote Java.')
        if (seen.has(name.toLowerCase())) throw fail('Entrada duplicada no pacote Java.')
        seen.add(name.toLowerCase())
        expanded += entry.header.size
        if (expanded > 1024 * 1024 * 1024) throw fail('O pacote Java excedeu o limite de tamanho.')
    }
    for (const entry of entries) {
        const file = path.join(staging, ...entry.entryName.replace(/\/$/, '').split('/'))
        if (entry.isDirectory) await fs.mkdir(file, { recursive: true })
        else {
            await fs.mkdir(path.dirname(file), { recursive: true })
            await fs.writeFile(file, entry.getData(), { flag: 'wx' })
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
    const zip = await downloadVerified(asset.url, asset.size, asset.sha256, { fetchFile, allowed: javaDownloadURL, report: percent => report('Baixando Java 21...', percent) })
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
        return path.join(target, 'bin', 'java.exe')
    } finally { await fs.rm(staging, { recursive: true, force: true }) }
}
module.exports = { PreparationError, downloadVerified, selectJavaAsset, javaDownloadURL, javaValid, ensureJava }
