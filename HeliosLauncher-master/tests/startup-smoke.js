// Runs inside the actual packaged Electron process, only when requested by CI.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

exports.attach = (window, app) => {
    // The OS activation manager starts MSIX as a non-child process. Record
    // the real renderer result in the isolated test directory for CI.
    const report = (ok, error) => {
        if (!process.argv.includes('--aurorion-msix-smoke')) return
        fs.writeFileSync(path.join(app.getPath('appData'), 'startup-smoke-result.json'), JSON.stringify({ok, error: error ? String(error) : null}))
    }
    const watchdog = setTimeout(() => {
        console.error('Startup smoke test timed out')
        report(false, 'Startup smoke test timed out')
        app.exit(1)
    }, 45000)
    const fail = error => {
        clearTimeout(watchdog)
        console.error('Startup smoke test failed:', error)
        report(false, error)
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
                    links: Array.from(document.querySelectorAll('.portal-links a'), a => a.href),
                    count: !!document.getElementById('player_count'), clean: !document.querySelector('#landingContainer #aurorionRam, #landingContainer [data-news-id]'), community: !!document.querySelector('#landingContainer .community-panel') }
            })()`)
            assert.equal(hero.heading, 'Oblivion')
            assert.ok(!hero.text.includes('NeoForge') && !hero.text.includes('AutoModpack') && !hero.text.includes('sp-01.redhosting'))
            assert.equal(hero.count, true)
            assert.equal(hero.clean&&hero.community,true)
            assert.deepEqual(hero.links, [
                'https://aurorionstudios.cloud/', 'https://aurorionstudios.cloud/wiki',
                'https://discord.gg/63VTffYqby'
            ])
            await window.webContents.executeJavaScript(`(async () => {
                try { await window.aurorion.openLink('https://example.invalid/'); return false }
                catch { return true }
            })()`).then(value => assert.equal(value, true))
            // The exact user-supplied WebP must also be readable in the packaged app.
            const image = await window.webContents.executeJavaScript(`(async () => {
                const bg = getComputedStyle(document.getElementById("aurorionHeroImage")).backgroundImage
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
                const dialog = document.getElementById('aurorionPerformancePage')
                const until = Date.now()+3000
                while (document.getElementById('aurorionPerformanceSave').disabled && Date.now()<until) await new Promise(r=>setTimeout(r,50))
                const api = await window.aurorion.getPerformance()
                return {open:!dialog.hidden,ram:Number(document.getElementById('aurorionRam').value),expected:api.settings.ram,direct:api.directEnabled,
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
            // Storage and news are on-demand in the same renderer.
            const extras=await window.webContents.executeJavaScript(`(async()=>{
                const el=id=>document.getElementById(id)
                const wait=async pred=>{const until=Date.now()+5000;while(!pred()&&Date.now()<until)await new Promise(r=>setTimeout(r,25));if(!pred())throw new Error('Extras timeout')}
                el('aurorionResolution').value='1280x720'
                el('aurorionDisplayMode').value='windowed'
                el('aurorionCloseOfficial').checked=true
                document.querySelector('[data-settings-tab="downloads"]').click()
                el('aurorionDownloadConcurrency').value='2'
                document.querySelector('[data-settings-tab="performance"]').click()
                el('aurorionPerformanceSave').click()
                await wait(()=>el('aurorionPerfFeedback').textContent==='Configurações salvas.')
                const settings=(await window.aurorion.getPerformance()).settings
                el('aurorionOpenStorage').click()
                await wait(()=>el('aurorionStorageList').children.length===10)
                const storageOpen=!document.querySelector('[data-settings-pane="storage"]').hidden
                document.querySelector('[data-settings-tab="performance"]').click()
                const settingsStayed=!el('aurorionPerformancePage').hidden
                el('aurorionOpenHome').click()
                el('aurorionHomeEvents').click()
                await wait(()=>el('aurorionEventsList').querySelectorAll('[data-news-id]').length===1)
                const eventsOnly=!el('aurorionEventsSection').hidden&&el('aurorionNewsSection').hidden&&!el('aurorionEventsList').closest('#landingContainer')
                el('aurorionNewsTab').click()
                await wait(()=>el('aurorionNewsList').children.length===2)
                el('aurorionHistoryTab').click()
                const history=el('aurorionHistorySection').textContent.includes('0.5.1')&&!el('aurorionHistorySection').hidden
                el('aurorionOpenSettings').click()
                await wait(()=>!el('aurorionPerformancePage').hidden)
                return {resolution:settings.resolution,mode:settings.displayMode,close:settings.closeAfterOfficial,concurrency:settings.downloadConcurrency,storageOpen,settingsStayed,eventsOnly,history}
            })()`)
            assert.deepEqual(extras,{resolution:'1280x720',mode:'windowed',close:true,concurrency:2,storageOpen:true,settingsStayed:true,eventsOnly:true,history:true})
            const customization = await window.webContents.executeJavaScript(`(async () => {
                const el=id=>document.getElementById(id)
                const wait=async pred=>{const until=Date.now()+6000;while(!pred()&&Date.now()<until)await new Promise(r=>setTimeout(r,25));if(!pred())throw new Error('Appearance timeout')}
                el('aurorionOpenAppearance').click()
                const dialog=el('aurorionAppearancePage')
                await wait(()=>!dialog.hidden&&!el('aurorionAppearanceDone').disabled)
                const select=async(id,value)=>{
                    const input=el(id);input.value=value
                    input.dispatchEvent(new Event('input',{bubbles:true}))
                    input.dispatchEvent(new Event('change',{bubbles:true}))
                    await wait(()=>!el('aurorionAppearanceDone').disabled)
                }
                const original=getComputedStyle(el('launch_button')).backgroundColor
                await select('aurorionAccent','#0f7fdd')
                await select('aurorionPanel','#336633')
                await select('aurorionShade','75')
                const canvas=document.createElement('canvas')
                canvas.width=2560;canvas.height=1440
                const ctx=canvas.getContext('2d')
                ctx.fillStyle='#164b63';ctx.fillRect(0,0,2560,1440)
                const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp'))
                const dt=new DataTransfer()
                dt.items.add(new File([blob],'fixture.webp',{type:'image/webp'}))
                el('aurorionBackgroundFile').files=dt.files
                el('aurorionBackgroundFile').dispatchEvent(new Event('change',{bubbles:true}))
                await wait(()=>!el('aurorionAppearanceDone').disabled)
                const first=await window.aurorion.getAppearance()
                const dt2=new DataTransfer()
                dt2.items.add(new File([blob],'fixture2.webp',{type:'image/webp'}))
                el('aurorionBackgroundFile').files=dt2.files
                el('aurorionBackgroundFile').dispatchEvent(new Event('change',{bubbles:true}))
                await wait(()=>!el('aurorionAppearanceDone').disabled)
                if((await window.aurorion.getAppearance()).backgrounds.length!==2)throw new Error('Gallery import failed')
                el('aurorionGallery').value='1'
                el('aurorionGallery').dispatchEvent(new Event('change',{bubbles:true}))
                await wait(()=>!el('aurorionAppearanceDone').disabled)
                el('aurorionReduceMotion').checked=true
                el('aurorionReduceMotion').dispatchEvent(new Event('change',{bubbles:true}))
                await wait(()=>!el('aurorionAppearanceDone').disabled)
                const state=await window.aurorion.getAppearance()
                if(state.backgroundUrl!==first.backgroundUrl||!state.reduceMotion||!document.documentElement.hasAttribute('data-reduce-motion'))throw new Error('Gallery or motion not applied')
                if(!state.backgroundUrl)throw new Error(el('aurorionAppearanceFeedback').textContent)
                const picture=new Image();picture.src=state.backgroundUrl;await picture.decode()
                const invalid=new DataTransfer()
                invalid.items.add(new File(['GIF89a'],'invalid.gif',{type:'image/gif'}))
                el('aurorionBackgroundFile').files=invalid.files
                el('aurorionBackgroundFile').dispatchEvent(new Event('change',{bubbles:true}))
                await wait(()=>!el('aurorionAppearanceDone').disabled)
                const afterInvalid=await window.aurorion.getAppearance()
                el('aurorionAppearanceDone').click()
                return {accent:state.accent,panel:state.panel,shade:state.shade,width:picture.naturalWidth,height:picture.naturalHeight,
                    changed:getComputedStyle(el('launch_button')).backgroundColor!==original,
                    background:getComputedStyle(document.getElementById("aurorionHeroImage")).backgroundImage.includes('background.jpg'),
                    invalidPreserved:afterInvalid.backgroundUrl===state.backgroundUrl,
                    settingsClosed:el('aurorionPerformancePage').hidden}
            })()`)
            assert.deepEqual(customization,{accent:'#0f7fdd',panel:'#336633',shade:75,width:1920,height:1080,changed:true,background:true,invalidPreserved:true,settingsClosed:true})
            // Reload the actual packaged renderer to verify local persistence.
            await new Promise((resolve,reject)=>{
                window.webContents.once('did-finish-load',resolve)
                window.webContents.once('did-fail-load',(_,code,description)=>reject(new Error(code+': '+description)))
                window.webContents.reload()
            })
            const restored=await window.webContents.executeJavaScript(`(async()=>{
                const el=id=>document.getElementById(id)
                const until=Date.now()+6000
                while(!getComputedStyle(document.getElementById("aurorionHeroImage")).backgroundImage.includes('background.jpg')&&Date.now()<until)await new Promise(r=>setTimeout(r,25))
                const persisted={background:getComputedStyle(document.getElementById("aurorionHeroImage")).backgroundImage.includes('background.jpg'),
                    accent:document.documentElement.style.getPropertyValue('--appearance-accent'),
                    panel:document.documentElement.style.getPropertyValue('--appearance-panel-color')}
                el('aurorionOpenSettings').click()
                while(el('aurorionPerformanceSave').disabled&&Date.now()<until)await new Promise(r=>setTimeout(r,25))
                el('aurorionOpenAppearance').click()
                while((el('aurorionAppearancePage').hidden||el('aurorionAppearanceDone').disabled)&&Date.now()<until)await new Promise(r=>setTimeout(r,25))
                el('aurorionResetAppearance').click()
                while(el('aurorionAppearanceDone').disabled&&Date.now()<until)await new Promise(r=>setTimeout(r,25))
                const state=await window.aurorion.getAppearance()
                el('aurorionAppearanceDone').click()
                return {persisted,state,defaultCover:getComputedStyle(document.getElementById("aurorionHeroImage")).backgroundImage.includes('aurorion-cover.webp'),
                    defaultAccent:!document.documentElement.hasAttribute('data-custom-accent'),
                    defaultPanel:!document.documentElement.hasAttribute('data-custom-panel'),
                    defaultShade:!document.documentElement.hasAttribute('data-custom-shade')}
            })()`)
            assert.deepEqual(restored,{persisted:{background:true,accent:'#0f7fdd',panel:'#336633'},state:{accent:'#a78bfa',panel:'#171127',shade:50,reduceMotion:false,activeBackground:null,backgroundUrl:null,backgrounds:[{id:1,label:'Fundo 1'},{id:2,label:'Fundo 2'}],maxBackgrounds:8},defaultCover:true,defaultAccent:true,defaultPanel:true,defaultShade:true})
            window.setSize(960,600)
            await new Promise(resolve=>setTimeout(resolve,200))
            const layout=await window.webContents.executeJavaScript(`(()=>{
                const r=id=>document.getElementById(id).getBoundingClientRect()
                const play=r('launch_button'),image=r('aurorionHeroImage')
                return play.width>100&&image.width>200&&play.right<=innerWidth&&play.bottom<=innerHeight&&image.bottom<=innerHeight
            })()`)
            assert.equal(layout,true)
            clearTimeout(watchdog)
            console.log('Startup smoke test passed: main view, play button, setup, image import, theme persistence, gallery, news, storage, display options, reset and IPC.')
            report(true)
            app.exit(0)
        } catch (error) {
            fail(error)
        }
    })
}
