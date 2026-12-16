// Minecraft Java's uncompressed servers.dat (NBT). Preserve existing bytes and
// append only our server's compound entry. Never modify the user's main .minecraft.
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

const MAX_FILE = 8 * 1024 * 1024
const MAX_ITEMS = 100000
function nbtString(value) {
    const bytes = Buffer.from(value, 'utf8')
    if (bytes.length > 65535) throw new Error('NBT string too long')
    const length = Buffer.alloc(2)
    length.writeUInt16BE(bytes.length)
    return Buffer.concat([length, bytes])
}
function namedString(name, value) {
    return Buffer.concat([Buffer.from([8]), nbtString(name), nbtString(value)])
}
function entry(server) {
    return Buffer.concat([namedString('name', server.name), namedString('ip', server.address), Buffer.from([0])])
}
function newServerList(server) {
    return Buffer.concat([
        Buffer.from([10, 0, 0, 9]), nbtString('servers'),
        Buffer.from([10, 0, 0, 0, 1]), entry(server), Buffer.from([0])
    ])
}

// Walk NBT without reserializing other servers, icons or settings.
function addServer(data, server) {
    if (!Buffer.isBuffer(data) || data.length > MAX_FILE) throw new Error('Unsupported servers.dat size')
    let offset = 0
    const take = count => {
        if (!Number.isSafeInteger(count) || count < 0 || offset + count > data.length) throw new Error('Invalid NBT')
        const start = offset
        offset += count
        return start
    }
    const byte = () => data.readUInt8(take(1))
    const short = () => data.readUInt16BE(take(2))
    const int = () => data.readInt32BE(take(4))
    const str = () => { const n = short(); const start = take(n); return data.toString('utf8', start, start + n) }
    const count = () => { const n = int(); if (n < 0 || n > MAX_ITEMS) throw new Error('Invalid NBT count'); return n }
    const compound = (depth, onString) => {
        if (depth > 32) throw new Error('NBT nesting limit')
        while (true) {
            const type = byte()
            if (type === 0) return
            const name = str()
            if (type === 8 && onString) onString(name, str())
            else skip(type, depth + 1)
        }
    }
    function skip(type, depth) {
        if (depth > 32) throw new Error('NBT nesting limit')
        const fixed = [0, 1, 2, 4, 8, 4, 8]
        if (type >= 1 && type <= 6) { take(fixed[type]); return }
        if (type === 7 || type === 11 || type === 12) {
            const n = int()
            if (n < 0) throw new Error('Invalid NBT array')
            take(n * (type === 7 ? 1 : type === 11 ? 4 : 8)); return
        }
        if (type === 8) { str(); return }
        if (type === 9) {
            const element = byte(), n = count()
            if (element > 12 || (n && element === 0)) throw new Error('Invalid NBT list')
            if (element >= 1 && element <= 6) take(n * fixed[element])
            else for (let i = 0; i < n; i++) skip(element, depth + 1)
            return
        }
        if (type === 10) { compound(depth); return }
        throw new Error('Unsupported NBT tag')
    }

    if (byte() !== 10) throw new Error('Invalid root')
    str()
    let list, present = false
    while (true) {
        const type = byte()
        if (type === 0) break
        const name = str()
        if (name !== 'servers') { skip(type, 1); continue }
        if (type !== 9 || list) throw new Error('Invalid servers list')
        const typeOffset = offset
        const element = byte(), n = count()
        if ((n > 0 && element !== 10) || element > 12) throw new Error('Invalid server entry')
        for (let i = 0; i < n; i++) {
            compound(1, (key, value) => {
                if (key === 'ip' && value.toLowerCase() === server.address.toLowerCase()) present = true
            })
        }
        list = { typeOffset, end: offset, count: n }
    }
    if (offset !== data.length || !list) throw new Error('Unsupported servers.dat')
    if (present) return { changed: false, data }
    const header = Buffer.alloc(5)
    header[0] = 10
    header.writeInt32BE(list.count + 1, 1)
    return { changed: true, data: Buffer.concat([
        data.subarray(0, list.typeOffset), header,
        data.subarray(list.typeOffset + 5, list.end), entry(server), data.subarray(list.end)
    ]) }
}

async function ensureServer(gameDir, server) {
    await fs.mkdir(gameDir, { recursive: true })
    const target = path.join(gameDir, 'servers.dat')
    let previous = null
    try {
        const stat = await fs.lstat(target)
        if (!stat.isFile() || stat.size > MAX_FILE) throw new Error('Unsupported servers.dat')
        previous = await fs.readFile(target)
    } catch (error) {
        if (error.code !== 'ENOENT') throw error
    }
    const next = previous ? addServer(previous, server) : { changed: true, data: newServerList(server) }
    if (!next.changed) return false
    const token = randomUUID()
    const temporary = target + '.' + token + '.tmp'
    try {
        await fs.writeFile(temporary, next.data, { flag: 'wx' })
        if (previous) {
            // Keep a backup and refuse to overwrite if Minecraft changed the list.
            if (!(await fs.readFile(target)).equals(previous)) throw new Error('Server list changed')
            await fs.writeFile(target + '.' + token + '.bak', previous, { flag: 'wx' })
            if (!(await fs.readFile(target)).equals(previous)) throw new Error('Server list changed')
            await fs.rename(temporary, target)
        } else {
            // Exclusive creation: never overwrite a list created by another process.
            await fs.link(temporary, target)
        }
        return true
    } finally {
        await fs.rm(temporary, { force: true })
    }
}

module.exports = { newServerList, addServer, ensureServer }
