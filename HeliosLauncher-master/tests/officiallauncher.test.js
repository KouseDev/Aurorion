const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const config = require('../app/aurorion-config.json')
const { getDirectories, installerUrl, detectNeoForge, getStatus, openModsFolder, openOfficialLauncher } = require('../app/assets/js/officiallauncher')

test('modo auxiliar não depende de conta Microsoft nem manifesto Helios', () => {
    assert.equal(config.launchMode, 'official')
    assert.equal(require('../app/assets/js/microsoftLogin').enabled({...config,directLaunchEnabled:false}),false)
    assert.equal(config.distributionReady, false)
    assert.equal(installerUrl(config.server.neoForgeVersion), 'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.250/neoforge-21.1.250-installer.jar')
    assert.throws(() => installerUrl('../wrong'))
})
test('verifica somente o manifesto exato e rejeita versões incorretas', async t => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurorion-test-'))
    t.after(() => fs.rm(temp, { recursive: true, force: true }))
    const dirs = getDirectories(temp)
    const id = 'neoforge-21.1.250'
    const versionDir = path.join(dirs.minecraft, 'versions', id)
    const manifest = path.join(versionDir, id + '.json')
    await fs.mkdir(versionDir, { recursive: true })
    assert.equal(await detectNeoForge(dirs.minecraft, config.server), false)
    await fs.writeFile(manifest, JSON.stringify({ id, inheritsFrom: '1.21' }))
    assert.equal(await detectNeoForge(dirs.minecraft, config.server), false)
    await fs.writeFile(manifest, 'corrompido')
    assert.equal(await detectNeoForge(dirs.minecraft, config.server), false)
    await fs.writeFile(manifest, JSON.stringify({ id, inheritsFrom: '1.21.1' }))
    assert.deepEqual(await getStatus(temp, config.server, 'win32'), { supported: true, installed: true, gameDirectory: dirs.game })
    assert.equal((await getStatus(temp, config.server, 'linux')).supported, false)
})
test('cria pasta isolada e só abre o local esperado', async t => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'aurorion-test-'))
    t.after(() => fs.rm(temp, { recursive: true, force: true }))
    const dirs = getDirectories(temp)
    let opened
    await openModsFolder(temp, { openPath: async p => { opened = p; return '' } })
    assert.equal(opened, dirs.mods)
    assert.equal((await fs.stat(dirs.mods)).isDirectory(), true)
    assert.notEqual(dirs.game, dirs.minecraft)
    await assert.rejects(openModsFolder(temp, { openPath: async () => 'Falha' }), /Falha/)
})
test('abertura do launcher usa comando fixo e não promete sucesso em falhas', async () => {
    let called = 0
    const execute = async (exe, args) => {
        called++
        assert.equal(exe, 'powershell.exe')
        assert.ok(args.at(-1).includes("Get-StartApps | Where-Object"))
    }
    const shell = { openPath: async () => '' }
    assert.equal((await openOfficialLauncher(shell, 'linux', {}, execute)).ok, false)
    assert.equal(called, 0)
    assert.equal((await openOfficialLauncher(shell, 'win32', {}, execute)).ok, true)
    assert.equal(called, 1)
    assert.equal((await openOfficialLauncher(shell, 'win32', {}, async () => { throw new Error('missing') })).ok, false)
})
