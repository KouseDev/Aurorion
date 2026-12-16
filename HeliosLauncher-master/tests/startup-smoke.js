// Runs inside the actual packaged Electron process, only when requested by CI.
const assert = require('node:assert/strict')

exports.attach = (window, app) => {
    const watchdog = setTimeout(() => {
        console.error('Startup smoke test timed out')
        app.exit(1)
    }, 20000)
    const fail = error => {
        clearTimeout(watchdog)
        console.error('Startup smoke test failed:', error)
        app.exit(1)
    }

    window.webContents.once('preload-error', (_, file, error) => fail(error))
    window.webContents.once('render-process-gone', (_, details) => fail(details.reason))
    window.webContents.once('did-fail-load', (_, code, description) => fail(code + ': ' + description))

    window.webContents.once('did-finish-load', async () => {
        try {
            const view = await window.webContents.executeJavaScript(`(() => {
                const visible = id => !!document.getElementById(id)?.getBoundingClientRect().height
                const button = document.getElementById('launch_button')
                const ready = document.body.dataset.startup === 'ready'
                const enabled = !!button && !button.disabled
                if (ready && enabled) button.click()
                return {
                    main: visible('main') && visible('landingContainer'),
                    spinner: visible('loadingContainer'),
                    ready, enabled,
                    setup: !!document.getElementById('aurorionSetupDialog')?.open,
                    isolated: typeof require === 'undefined'
                }
            })()`)
            assert.deepEqual(view, {
                main: true, spinner: false, ready: true, enabled: true, setup: true, isolated: true
            })
            const hero = await window.webContents.executeJavaScript(`(() => {
                const el = document.querySelector('.aurorion-hero')
                return { heading: el.querySelector('h1').textContent, text: el.textContent,
                    links: Array.from(el.querySelectorAll('a'), a => a.href),
                    count: !!document.getElementById('player_count') }
            })()`)
            assert.equal(hero.heading, 'Aurorion')
            assert.ok(!hero.text.includes('NeoForge') && !hero.text.includes('AutoModpack') && !hero.text.includes('sp-01.redhosting'))
            assert.equal(hero.count, true)
            assert.deepEqual(hero.links, [
                'https://aurorionstudios.cloud/', 'https://aurorionstudios.cloud/wiki',
                'https://aurorionstudios.cloud/eventos', 'https://discord.gg/63VTffYqby'
            ])
            await window.webContents.executeJavaScript(`(async () => {
                try { await window.aurorion.openLink('https://example.invalid/'); return false }
                catch { return true }
            })()`).then(value => assert.equal(value, true))
            // The exact user-supplied WebP must also be readable in the packaged app.
            const image = await window.webContents.executeJavaScript(`(async () => {
                const bg = getComputedStyle(document.body).backgroundImage
                const picture = new Image()
                picture.src = 'assets/images/aurorion-cover.webp'
                await picture.decode()
                return { width: picture.naturalWidth, height: picture.naturalHeight, applied: bg.includes('aurorion-cover.webp') }
            })()`)
            assert.deepEqual(image, { width: 797, height: 448, applied: true })
            // A clean computer should show the first-run official launcher instructions,
            // never download files or create a profile before the launcher initializes.
            const firstRun = await window.webContents.executeJavaScript(`(async () => {
                const dialog = document.getElementById('aurorionSetupDialog')
                const until = Date.now() + 6000
                while (dialog.dataset.state === 'working' && Date.now() < until) await new Promise(r => setTimeout(r, 50))
                return {
                    state: dialog.dataset.state,
                    openButton: !dialog.querySelector('[data-setup-action="official-launcher"]').hidden,
                    retry: !dialog.querySelector('[data-setup-action="prepare-launch"]').hidden,
                    text: document.getElementById('aurorionSetupFeedback').textContent,
                }
            })()`)
            assert.equal(firstRun.state, 'error')
            assert.equal(firstRun.openButton, true)
            assert.equal(firstRun.retry, true)
            assert.match(firstRun.text, /Não precisa criar o perfil/)
            // Verify the actual IPC bridge and local setup status, without downloading anything.
            const status = await window.webContents.executeJavaScript('window.aurorion.status()')
            assert.equal(status.supported, true)
            assert.equal(typeof status.installed, 'boolean')
            assert.equal(typeof status.gameDirectory, 'string')
            await window.webContents.executeJavaScript("document.getElementById('aurorionSetupClose').click()")
            assert.equal(await window.webContents.executeJavaScript("document.getElementById('aurorionSetupDialog').open"), false)
            const settings = await window.webContents.executeJavaScript(`(async () => {
                document.getElementById('aurorionOpenSettings').click()
                const dialog = document.getElementById('aurorionPerformanceDialog')
                const until = Date.now()+3000
                while (!dialog.open && Date.now()<until) await new Promise(r=>setTimeout(r,50))
                const api = await window.aurorion.getPerformance()
                return {open:dialog.open,ram:Number(document.getElementById('aurorionRam').value),expected:api.settings.ram,direct:api.directEnabled,
                    verify:document.getElementById('aurorionIndependent').textContent.trim(),
                    closeHidden:document.getElementById('aurorionCloseAfterOption').hidden,
                    disclaimer:!!document.getElementById('aurorionSetupDisclaimer'),
                    preset:document.getElementById('aurorionPreset').value,
                    presets:[...document.getElementById('aurorionPreset').options].map(o=>o.value),
                    details:!!document.getElementById('aurorionDownloadDetails')}
            })()`)
            assert.equal(settings.open,true)
            assert.equal(settings.ram,settings.expected)
            assert.equal(settings.direct,false)
            assert.equal(settings.verify,'Verificar e reparar')
            assert.equal(settings.closeHidden,true)
            assert.equal(settings.disclaimer,false)
            assert.equal(settings.preset,'balanced')
            assert.deepEqual(settings.presets,['light','balanced','high','custom'])
            assert.equal(settings.details,true)
            clearTimeout(watchdog)
            console.log('Startup smoke test passed: main view, play button, setup dialog and IPC.')
            app.exit(0)
        } catch (error) {
            fail(error)
        }
    })
}
