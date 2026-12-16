const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const config = require('../app/aurorion-config.json')
const { getDirectories } = require('../app/assets/js/officiallauncher')
const { prepareGame, updateProfile, ensureProfiles, assertClosed } = require('../app/assets/js/prepareGame')
const { selectJavaAsset, downloadVerified, javaDownloadURL } = require('../app/assets/js/managedJava')

function javaAsset() {
    return { binary: { architecture:'x64', os:'windows', image_type:'jdk', jvm_impl:'hotspot', package:{
        name:'OpenJDK21U-jdk_x64_windows_hotspot_21.0.13_8.zip',
        link:'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B8/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13_8.zip',
        checksum:'a'.repeat(64), size:12345
    } } }
}
test('selects only official Java 21 Windows x64 packages', () => {
    const asset = javaAsset()
    assert.equal(selectJavaAsset([asset]).size, 12345)
    asset.binary.package.link = asset.binary.package.link.replace('github.com', 'example.invalid')
    assert.throws(() => selectJavaAsset([asset]))
    assert.equal(javaDownloadURL(new URL('https://example.invalid/file')), false)
})
test('verifies download hash/size and rejects untrusted redirects', async () => {
    const bytes = Buffer.from('official fixture')
    const hash = createHash('sha256').update(bytes).digest('hex')
    const url = 'https://github.com/adoptium/temurin21-binaries/releases/download/test/file.zip'
    const opts = { allowed:javaDownloadURL, fetchFile:async () => new Response(bytes) }
    assert.deepEqual(await downloadVerified(url, bytes.length, hash, opts), bytes)
    await assert.rejects(downloadVerified(url, bytes.length, '0'.repeat(64), opts))
    await assert.rejects(downloadVerified(url, bytes.length - 1, hash, opts))
    await assert.rejects(downloadVerified(url, bytes.length, hash, {
        allowed:javaDownloadURL, fetchFile:async () => new Response(null,{status:302,headers:{location:'https://example.invalid/zip'}})
    }))
})
test('profile is idempotent, preserves unrelated profiles and opaque settings', () => {
    const dirs = { game:path.resolve('isolated-game') }
    const data = { profiles:{ vanilla:{name:'Vanilla',gameDir:'other',lastVersionId:'1.21.1'} }, settings:{sound:false}, selectedUser:'opaque' }
    const java = path.join(dirs.game,'java','bin','java.exe')
    const id = updateProfile(data, dirs, config.server, java, '2026-12-16T00:00:00Z')
    const idAgain = updateProfile(data, dirs, config.server, java, '2026-12-17T00:00:00Z')
    assert.equal(id, idAgain)
    assert.deepEqual(data.profiles.vanilla, {name:'Vanilla',gameDir:'other',lastVersionId:'1.21.1'})
    assert.equal(data.selectedUser,'opaque')
    assert.equal(data.settings.sound,false)
    assert.equal(data.profiles[id].lastVersionId,'neoforge-21.1.250')
    assert.equal(data.profiles[id].gameDir,dirs.game)
    assert.equal(data.profiles[id].javaDir,path.join(path.dirname(java),'javaw.exe'))
})
test('prepares all stages in an isolated directory without touching auth files', async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-prep-'))
    t.after(() => fs.rm(dir,{recursive:true,force:true}))
    const dirs = getDirectories(dir), events = [], actions = []
    const options = {
        checkClosed:async () => {},
        ensureJava:async (root, report) => {actions.push('java'); report('download', 50); return path.join(root,'java21','bin','java.exe')},
        ensureNeoForge:async () => {actions.push('neoforge')},
        installMod:async () => {actions.push('mod')},
        ensureServer:async () => {actions.push('server')}
    }
    assert.equal((await prepareGame(dir,config,() => {},options)).needsLauncher,true)
    assert.deepEqual(actions,[])
    await fs.mkdir(dirs.minecraft,{recursive:true})
    const file = path.join(dirs.minecraft,'launcher_profiles_microsoft_store.json')
    const auth = path.join(dirs.minecraft,'launcher_accounts.json')
    await fs.writeFile(auth,'not-read-or-modified')
    await fs.writeFile(file,JSON.stringify({profiles:{other:{name:'Other'}}}))
    assert.equal((await prepareGame(dir,config,p => events.push(p),options)).ok,true)
    assert.deepEqual(actions,['java','neoforge','mod','server'])
    const data = JSON.parse(await fs.readFile(file,'utf8'))
    assert.equal(data.profiles.other.name,'Other')
    assert.equal(data.profiles[data.selectedProfile].name,'Aurorion')
    assert.equal(await fs.readFile(auth,'utf8'),'not-read-or-modified')
    assert.deepEqual([...new Set(events.map(e=>e.stage))],[0,1,2,3,4,5,6])
    assert.ok(events.some(e=>e.percent===50))
    await fs.writeFile(file,'bad JSON')
    await assert.rejects(ensureProfiles([file],dirs,config.server,'java.exe'))
    assert.equal(await fs.readFile(file,'utf8'),'bad JSON')
})
test('refuses to modify installation while Minecraft Launcher is active but allows unrelated Java', async () => {
    await assert.rejects(assertClosed(async () => ({stdout:'"MinecraftLauncher.exe","123","Console","1","4 K"'})), /Feche/)
    await assert.doesNotReject(assertClosed(async () => ({stdout:'"javaw.exe","123","Console","1","4 K"'})))
    await assert.doesNotReject(assertClosed(async () => ({stdout:'"explorer.exe","123","Console","1","4 K"'})))
})
