const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const config = require('../app/aurorion-config.json')
const pkg = require('../package.json')

test('servidor e perfil de jogo do Aurorion', () => {
    assert.equal(config.server.address, 'sp-01.redhosting.com.br:25570')
    assert.equal(config.server.minecraftVersion, '1.21.1')
    assert.equal(config.server.neoForgeVersion, '21.1.250')
    assert.equal(config.server.javaOptions.suggestedMajor, 21)
    assert.equal(config.server.autoconnect, true)
    assert.equal(config.discordUrl, 'https://discord.gg/63VTffYqby')
    assert.equal(config.siteUrl, 'https://aurorionstudios.cloud/')
    assert.equal(config.wikiUrl, 'https://aurorionstudios.cloud/wiki')
    assert.equal(config.eventsUrl, 'https://aurorionstudios.cloud/eventos')
})
test('prévia não usa credenciais ou módulos de terceiros', () => {
    assert.equal(config.distributionReady, false)
    assert.equal(config.autoUpdatesEnabled, false)
    assert.deepEqual(config.server.modules, [])
    assert.ok(!config.microsoftClientId || /^[0-9a-f-]{36}$/i.test(config.microsoftClientId))
    const distro = fs.readFileSync(path.join(__dirname, '../app/assets/js/distromanager.js'), 'utf8')
    assert.ok(!distro.includes('helios-files'))
})
test('metadados e arquivos de identidade', () => {
    assert.equal(pkg.productName, 'Aurorion Launcher')
    for (const file of ['app/assets/images/aurorion-logo.png','app/assets/images/aurorion-cover.webp','build/icon.ico','app/assets/lang/pt_BR.toml']) {
        assert.ok(fs.statSync(path.join(__dirname, '..', file)).size > 0, file)
    }
})
