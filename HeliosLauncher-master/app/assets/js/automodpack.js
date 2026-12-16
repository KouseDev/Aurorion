const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')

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

function hash(buffer) {
    return createHash('sha256').update(buffer).digest('hex')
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
    return hash(await fs.readFile(file)) === spec.sha256 ? 'ready' : 'invalid'
}

function assertInstallable(state) {
    if (state === 'conflict') {
        throw new AutoModpackError('Há outra versão ou uma cópia duplicada do AutoModpack na pasta de mods. Mova-a para um backup antes de continuar.')
    }
    if (state === 'invalid') {
        throw new AutoModpackError('O AutoModpack existente não corresponde ao arquivo oficial. Mova-o para um backup e tente novamente.')
    }
}

async function downloadVerified(spec, fetchFile) {
    let response
    try {
        response = await fetchFile(spec.downloadUrl, { redirect: 'error', signal: AbortSignal.timeout(60000) })
    } catch {
        throw new AutoModpackError('Não foi possível baixar o AutoModpack. Verifique sua conexão ou use o download manual.')
    }
    if (!response.ok || !response.body) {
        throw new AutoModpackError('O download oficial do AutoModpack está indisponível. Tente novamente.')
    }
    const chunks = []
    let total = 0
    try {
        for await (const chunk of response.body) {
            total += chunk.length
            if (total > spec.size) throw new AutoModpackError('O download excedeu o tamanho esperado. Nenhum arquivo foi instalado.')
            chunks.push(Buffer.from(chunk))
        }
    } catch (error) {
        if (error instanceof AutoModpackError) throw error
        throw new AutoModpackError('O download foi interrompido. Tente novamente.')
    }
    const file = Buffer.concat(chunks, total)
    if (file.length !== spec.size || hash(file) !== spec.sha256) {
        throw new AutoModpackError('O download não passou na verificação SHA-256. Nenhum arquivo foi instalado.')
    }
    return file
}

async function install(modsDir, spec, fetchFile = globalThis.fetch) {
    const before = await status(modsDir, spec)
    if (before === 'ready') return { installed: false }
    assertInstallable(before)
    const verified = await downloadVerified(spec, fetchFile)
    await fs.mkdir(modsDir, { recursive: true })
    // Use a temporary file and a hard link in the same directory: no partial JAR
    // becomes visible under the final name, and an existing file is never overwritten.
    const temp = await fs.mkdtemp(path.join(modsDir, '.aurorion-install-'))
    try {
        const staging = path.join(temp, spec.fileName)
        await fs.writeFile(staging, verified, { flag: 'wx' })
        const current = await status(modsDir, spec)
        if (current === 'ready') return { installed: false }
        assertInstallable(current)
        try {
            await fs.link(staging, path.join(modsDir, spec.fileName))
        } catch (error) {
            if (error.code === 'EEXIST') {
                const next = await status(modsDir, spec)
                if (next === 'ready') return { installed: false }
                assertInstallable(next)
            }
            throw new AutoModpackError('Não foi possível salvar o AutoModpack com segurança. Verifique a pasta de mods ou use o download manual.')
        }
        return { installed: true }
    } finally {
        await fs.rm(temp, { recursive: true, force: true })
    }
}

module.exports = { AutoModpackError, status, install, validateSpec }
