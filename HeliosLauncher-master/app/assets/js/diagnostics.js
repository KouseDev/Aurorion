const fs = require('node:fs/promises')
const path = require('node:path')
const file = appData => path.join(appData, 'Aurorion', 'diagnostics.log')
async function record(appData, event, detail = '') {
    try {
        const target = file(appData)
        await fs.mkdir(path.dirname(target), { recursive: true })
        try { if ((await fs.stat(target)).size > 256 * 1024) await fs.rename(target, target + '.previous') } catch {}
        const clean = String(detail).replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, 400)
        await fs.appendFile(target, new Date().toISOString() + ' ' + event + ' ' + clean + '\n')
    } catch { /* diagnostics never block preparation */ }
}
module.exports = { file, record }
