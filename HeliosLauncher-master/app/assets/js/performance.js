const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { randomUUID } = require('node:crypto')
const MiB = 1024 ** 2

function limits(totalBytes = os.totalmem()) {
    const total = Math.floor(totalBytes / MiB)
    const max = Math.max(1024, Math.min(16384, Math.floor((total - Math.max(2048, total * .25)) / 512) * 512))
    return { total, min: 1024, max, recommended: Math.min(max, total < 10000 ? 4096 : total < 20000 ? 6144 : 8192) }
}
function validate(input = {}, totalBytes) {
    if (!input || typeof input !== 'object') input = {}
    const range = limits(totalBytes)
    const ram = Number.isInteger(input.ram) ? Math.max(range.min, Math.min(range.max, Math.floor(input.ram / 512) * 512)) : range.recommended
    return { ram, lowGraphics: input.lowGraphics === true, closeAfterLaunch: input.closeAfterLaunch !== false }
}
const filePath = appData => path.join(appData, 'Aurorion', 'performance.json')
async function read(appData) {
    try { return validate(JSON.parse(await fs.readFile(filePath(appData), 'utf8'))) }
    catch { return validate() }
}
async function writeAtomic(file, contents) {
    await fs.mkdir(path.dirname(file), { recursive: true })
    const tmp = file + '.' + randomUUID() + '.tmp'
    try { await fs.writeFile(tmp, contents, { flag: 'wx' }); await fs.rename(tmp, file) }
    finally { await fs.rm(tmp, { force: true }) }
}
async function save(appData, input) {
    const settings = validate(input)
    await writeAtomic(filePath(appData), JSON.stringify(settings, null, 2) + '\n')
    return settings
}
function memoryArgs(settings) {
    return ['-Xms512M', '-Xmx' + settings.ram + 'M', '-XX:+UseG1GC']
}
// Only the isolated Aurorion options file is modified, and only when requested.
async function graphics(game, settings) {
    if (!settings.lowGraphics) return
    const file = path.join(game, 'options.txt')
    let existing = ''
    try { existing = await fs.readFile(file, 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
    const edits = { renderDistance:'6', simulationDistance:'5', graphicsMode:'0', particles:'1', entityDistanceScaling:'0.75', maxFps:'60', clouds:'false' }
    const lines = existing.split(/\r?\n/).filter(Boolean)
    for (const [key, value] of Object.entries(edits)) {
        const i = lines.findIndex(line => line.startsWith(key + ':'))
        if (i < 0) lines.push(key + ':' + value)
        else lines[i] = key + ':' + value
    }
    if (existing) {
        try { await fs.writeFile(file + '.aurorion-backup', existing, { flag: 'wx' }) }
        catch (error) { if (error.code !== 'EEXIST') throw error }
    }
    await writeAtomic(file, lines.join('\n') + '\n')
}
module.exports = { limits, validate, read, save, graphics, memoryArgs, writeAtomic }
