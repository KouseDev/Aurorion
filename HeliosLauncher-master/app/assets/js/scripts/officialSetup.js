// Automatic preparation with no account credentials in the Aurorion renderer.
const setupDialog = document.getElementById('aurorionSetupDialog')
const setupFeedback = document.getElementById('aurorionSetupFeedback')
const setupProgress = document.getElementById('aurorionSetupProgress')
const downloadDetails=document.getElementById('aurorionDownloadDetails')
const setupClose = document.getElementById('aurorionSetupClose')
const setupRetry = setupDialog.querySelector('[data-setup-action="prepare-launch"]')
const setupMods = setupDialog.querySelector('[data-setup-action="open-mods"]')
setupMods.addEventListener('click',async()=>{
    if(!setupBusy)await window.aurorion.action('open-mods').catch(()=>{setupFeedback.textContent='Não foi possível abrir a pasta de mods.'})
})
const setupLogs = setupDialog.querySelector('[data-setup-action="open-game"]')
setupLogs.addEventListener('click',async()=>{if(!setupBusy)await window.aurorion.action('open-game').catch(()=>{})})
const setupCancelLogin=setupDialog.querySelector('[data-setup-action="cancel-login"]')
setupCancelLogin.addEventListener('click',()=>{setupCancelLogin.disabled=true;window.aurorion.action('cancel-login').catch(()=>{})})
const setupOpen = setupDialog.querySelector('[data-setup-action="official-launcher"]')
const setupDownload = setupDialog.querySelector('[data-setup-action="download-minecraft"]')
const setupSteps = Array.from(setupDialog.querySelectorAll('[data-step]'))
let setupBusy = false
let setupAction = 'prepare-launch'
let directAvailable = document.body.dataset.direct === 'true'
let playerName = null
let playAfterLogin = false
const accountButton = document.getElementById('accountButton')
const accountDialog = document.getElementById('accountDialog')
const accountFeedback = document.getElementById('accountFeedback')
const accountLogin = document.getElementById('accountLogin')
const accountSwitch = document.getElementById('accountSwitch')
const accountClose = document.getElementById('accountClose')
function updateAccount(name) {
    playerName = name || null
    accountButton.disabled = !directAvailable
    document.getElementById('user_text').textContent = directAvailable ? playerName || 'Entrar com Microsoft' : 'Login pelo Minecraft Launcher'
}
window.aurorion.getPerformance().then(result => {
    directAvailable = result.directEnabled
    updateAccount(result.name)
    if(directAvailable&&!result.name){
        window.aurorion.action('restore-direct').then(restored=>{
            if(restored.ok){
                updateAccount(restored.name)
                if(accountDialog.open&&!accountLogin.disabled)accountFeedback.textContent='Conta restaurada: '+restored.name+'.'
            }
        }).catch(()=>{})
    }
}).catch(()=>updateAccount(null))
function openAccount(play) {
    playAfterLogin = play
    accountFeedback.textContent = playerName ? 'Perfil Minecraft Java: '+playerName : 'Use uma conta com acesso ao Minecraft Java. O Aurorion tentará renovar o login salvo ou abrirá seu navegador.'
    accountLogin.hidden = !!playerName
    accountLogin.textContent = play ? 'Entrar e jogar' : 'Entrar com Microsoft'
    accountDialog.showModal()
}
accountButton.addEventListener('click',()=>openAccount(false))
function cancelAccount(){
    if(!accountLogin.disabled){accountDialog.close();return}
    accountClose.disabled=true
    accountFeedback.textContent='Cancelando login…'
    window.aurorion.action('cancel-login').catch(()=>{})
}
accountClose.addEventListener('click',cancelAccount)
accountDialog.addEventListener('cancel',event=>{if(accountLogin.disabled){event.preventDefault();cancelAccount()}})
async function connectAccount(switchUser) {
    accountLogin.disabled = accountSwitch.disabled = true
    accountClose.disabled=false;accountClose.textContent='Cancelar'
    accountFeedback.textContent = 'Verificando sua conta… Se o navegador abrir, conclua o login por lá.'
    try {
        const result = await window.aurorion.action(switchUser?'switch-direct':'login-direct')
        if (!result.ok) {accountFeedback.textContent=result.message;return}
        updateAccount(result.name)
        accountDialog.close()
        if (playAfterLogin) await showOfficialSetup(true)
    } catch {accountFeedback.textContent='Não foi possível entrar. Tente novamente.'}
    finally {accountLogin.disabled = accountSwitch.disabled = accountClose.disabled = false;accountClose.textContent='Voltar'}
}
accountLogin.addEventListener('click',()=>connectAccount(false))
accountSwitch.addEventListener('click',()=>connectAccount(true))

const formatBytes=value=>{
    if(value>=1024**3)return (value/1024**3).toFixed(2).replace('.',',')+' GB'
    if(value>=1024**2)return (value/1024**2).toFixed(1).replace('.',',')+' MB'
    return Math.round(value/1024)+' KB'
}
const formatEta=seconds=>seconds>=60?Math.ceil(seconds/60)+' min':Math.max(1,seconds)+' s'
function renderProgress({ stage, message, percent, download, cancelLogin }) {
    setupCancelLogin.hidden=!cancelLogin
    setupCancelLogin.disabled=false
    setupFeedback.textContent = message
    setupFeedback.dataset.error = 'false'
    if (Number.isInteger(percent)) setupProgress.value = Math.max(0, Math.min(100, percent))
    else setupProgress.removeAttribute('value')
    downloadDetails.hidden=!download || download.total<=0
    if(!downloadDetails.hidden){
        const parts=[formatBytes(download.received)+' / '+formatBytes(download.total)]
        if(download.speed>0 && download.received<download.total)parts.push(formatBytes(download.speed)+'/s')
        if(Number.isFinite(download.eta) && download.received<download.total)parts.push('~ '+formatEta(download.eta))
        downloadDetails.textContent=parts.join('  ·  ')
    }
    for (const [i, row] of setupSteps.entries()) {
        const state = i < stage ? 'done' : i === stage ? 'active' : 'pending'
        row.dataset.state = state
        row.querySelector('.step-icon').textContent = state === 'done' ? '✓' : state === 'active' ? '●' : '○'
    }
}
window.aurorion.onProgress(renderProgress)
async function startPreparation() {
    if (setupBusy) return
    setupBusy = true
    setupDialog.dataset.state = 'working'
    document.getElementById('aurorionSetupTitle').textContent = setupAction==='repair-game'?'Verificando arquivos':'Preparando sua jornada'
    setupClose.disabled = true
    setupMods.hidden = setupRetry.hidden = setupOpen.hidden = setupDownload.hidden = setupLogs.hidden = true
    setupProgress.hidden = false
    renderProgress({ stage: 0, message: 'Verificando a instalação...', percent: null })
    try {
        const result = await window.aurorion.action(setupAction)
        if(result.name) updateAccount(result.name)
        setupFeedback.textContent = result.message
        setupFeedback.dataset.error = result.ok ? 'false' : 'true'
        setupDialog.dataset.state = result.ok ? 'ready' : 'error'
        if (result.ok) {
            setupProgress.value = 100
            document.getElementById('aurorionSetupTitle').textContent = setupAction==='repair-game'?'Verificação concluída':'Instalação concluída'
            setupOpen.hidden = result.independent || !!result.launcherOpened
            if (result.close) setTimeout(() => window.aurorion.action('close-after-game'), 500)
        } else {
            setupRetry.hidden = false
            setupLogs.hidden = !result.gameExited
            setupMods.hidden = !/AutoModpack|NeoForge|\.jar/i.test(result.message)
            setupOpen.hidden = !result.needsLauncher
            setupDownload.hidden = !result.needsLauncher
        }
    } catch {
        setupDialog.dataset.state = 'error'
        setupFeedback.textContent = 'Não foi possível completar a preparação. Tente novamente.'
        setupFeedback.dataset.error = 'true'
        setupRetry.hidden = false
    } finally {
        setupBusy = false
        setupClose.disabled = false
        setupProgress.hidden = true
        setupCancelLogin.hidden=true
        downloadDetails.hidden=true
    }
}
async function showOfficialSetup(independent = false, repair = false) {
    if (!repair && directAvailable && !playerName) return openAccount(true)
    independent = independent || directAvailable
    setupAction = repair?'repair-game':independent?'prepare-independent':'prepare-launch'
    setupSteps[0].lastChild.textContent = independent ? ' Instalação' : ' Minecraft Launcher'
    setupSteps[3].lastChild.textContent = independent ? ' Arquivos do jogo' : ' Perfil Aurorion'
    setupSteps[5].lastChild.textContent = independent ? ' Servidor e desempenho' : ' Perfil Aurorion e servidor'

    if (!setupDialog.open) setupDialog.showModal()
    await startPreparation()
}
setupClose.addEventListener('click', () => { if (!setupBusy) setupDialog.close() })
setupDialog.addEventListener('cancel', event => { if (setupBusy) event.preventDefault() })
setupRetry.addEventListener('click', startPreparation)
for (const button of [setupOpen, setupDownload]) {
    button.addEventListener('click', async () => {
        if (setupBusy) return
        button.disabled = true
        try {
            const result = await window.aurorion.action(button.dataset.setupAction)
            setupFeedback.textContent = result.message + (button === setupOpen && setupDialog.dataset.state === 'error' ? ' Após iniciar e entrar na conta, feche-o antes de tentar novamente.' : '')
            setupFeedback.dataset.error = result.ok ? 'false' : 'true'
        } catch { setupFeedback.textContent = 'Não foi possível abrir. Tente novamente.' }
        finally { button.disabled = false }
    })
}

setupDialog.querySelector('[data-setup-action="open-diagnostics"]').addEventListener('click', async () => {
    if (!setupBusy) await window.aurorion.action('open-diagnostics').catch(()=>{})
})

// Settings remain in the same window; only preparation uses a modal.
const settingsPage = document.getElementById('aurorionPerformancePage')
const ramSlider = document.getElementById('aurorionRam')
const presetSelector=document.getElementById('aurorionPreset')
const lowGraphics = document.getElementById('aurorionLowGraphics')
const closeAfter = document.getElementById('aurorionCloseAfter')
const closeOfficial=document.getElementById('aurorionCloseOfficial'),resolution=document.getElementById('aurorionResolution'),displayMode=document.getElementById('aurorionDisplayMode')
const concurrency=document.getElementById('aurorionDownloadConcurrency')
const perfFeedback = document.getElementById('aurorionPerfFeedback')
const perfSave = document.getElementById('aurorionPerformanceSave')
const perfReset=document.getElementById('aurorionPerformanceReset')
const independentButton = document.getElementById('aurorionIndependent')
const logoutButton = document.getElementById('aurorionLogout')
const presetButtons=Array.from(document.querySelectorAll('[data-preset]'))
const repairButtons=[independentButton,...document.querySelectorAll('[data-repair]')]
const settingControls=[ramSlider,...presetButtons,lowGraphics,closeAfter,closeOfficial,resolution,displayMode,concurrency,perfSave,perfReset,...repairButtons]
let perfBusy = false,settingsLoaded=false,presets={},limits=null
const gb=value=>(Number(value)/1024).toLocaleString('pt-BR')+' GB'
function renderRam(){
    document.getElementById('aurorionRamValue').textContent=gb(ramSlider.value)
    for(const button of presetButtons)button.setAttribute('aria-pressed',String(button.dataset.preset===presetSelector.value))
}
function usePreset(name){
    const selected=presets[name]
    presetSelector.value=name
    if(selected){ramSlider.value=selected.ram;lowGraphics.checked=selected.lowGraphics}
    renderRam()
}
ramSlider.addEventListener('input',()=>{presetSelector.value='custom';renderRam()})
lowGraphics.addEventListener('change',()=>{presetSelector.value='custom';renderRam()})
presetSelector.addEventListener('change',()=>usePreset(presetSelector.value))
for(const button of presetButtons)button.addEventListener('click',()=>usePreset(button.dataset.preset))
function setPerfBusy(value){
    perfBusy=value
    for(const control of settingControls)control.disabled=value||!settingsLoaded
}
function applyPerformance(settings){
    ramSlider.value=settings.ram;presetSelector.value=settings.preset||'custom'
    lowGraphics.checked=settings.lowGraphics;closeAfter.checked=settings.closeAfterLaunch
    closeOfficial.checked=settings.closeAfterOfficial;resolution.value=settings.resolution;displayMode.value=settings.displayMode
    concurrency.value=String(settings.downloadConcurrency??'auto')
    renderRam()
}
async function loadSettings(){
    if(settingsLoaded||perfBusy)return
    setPerfBusy(true)
    perfFeedback.textContent='Carregando configurações…'
    try{
        const result=await window.aurorion.getPerformance()
        limits=result.limits;presets=limits.presets||{}
        ramSlider.min=limits.min;ramSlider.max=limits.max
        document.getElementById('aurorionRamMin').textContent=gb(limits.min)
        document.getElementById('aurorionRamMax').textContent=gb(limits.max)
        document.getElementById('aurorionRamHint').textContent='RAM detectada: '+gb(limits.total)+' · Recomendação inicial: '+gb(limits.recommended)+'. O modpack pode exigir mais.'
        document.getElementById('aurorionCloseOfficialOption').hidden=result.directEnabled
        document.getElementById('aurorionCloseAfterOption').hidden=!result.directEnabled
        logoutButton.hidden=!result.directEnabled
        updateAccount(result.name)
        applyPerformance(result.settings)
        settingsLoaded=true
        perfFeedback.textContent=''
    }catch{perfFeedback.textContent='Não foi possível carregar. Volte ao Início e abra Configurações novamente.'}
    finally{setPerfBusy(false)}
}
document.addEventListener('aurorion:page',event=>{if(event.detail==='settings')void loadSettings()})
async function savePerformance(){
    if(perfBusy||!settingsLoaded)return false
    setPerfBusy(true)
    try{
        const settings=await window.aurorion.savePerformance({preset:presetSelector.value,ram:Number(ramSlider.value),lowGraphics:lowGraphics.checked,closeAfterLaunch:closeAfter.checked,closeAfterOfficial:closeOfficial.checked,resolution:resolution.value,displayMode:displayMode.value,downloadConcurrency:concurrency.value==='auto'?'auto':Number(concurrency.value)})
        applyPerformance(settings)
        perfFeedback.textContent='Configurações salvas.'
        return true
    }catch{perfFeedback.textContent='Não foi possível salvar as configurações.';return false}
    finally{setPerfBusy(false)}
}
perfSave.addEventListener('click',savePerformance)
perfReset.addEventListener('click',()=>{
    if(!settingsLoaded||perfBusy)return
    applyPerformance({preset:'balanced',ram:presets.balanced.ram,lowGraphics:presets.balanced.lowGraphics,closeAfterLaunch:true,closeAfterOfficial:false,resolution:'default',displayMode:'default',downloadConcurrency:'auto'})
    perfFeedback.textContent='Padrões restaurados. Clique em Salvar alterações.'
})
for(const button of repairButtons)button.addEventListener('click',async()=>{if(await savePerformance())await showOfficialSetup(true,true)})
document.getElementById('aurorionOpenStorage').addEventListener('click',()=>window.aurorionUI.settingsTab('storage'))
async function localAction(button,action){
    button.disabled=true
    try{const result=await window.aurorion.action(action);perfFeedback.textContent=result.message;if(result.ok && action==='logout-direct')updateAccount(null)}
    catch{perfFeedback.textContent='Não foi possível concluir a ação.'}
    finally{button.disabled=false}
}
for(const button of document.querySelectorAll('[data-local-action]'))button.addEventListener('click',()=>localAction(button,button.dataset.localAction))
document.getElementById('aurorionDiagnostics').addEventListener('click',event=>localAction(event.currentTarget,'open-diagnostics'))
logoutButton.addEventListener('click',()=>localAction(logoutButton,'logout-direct'))
setPerfBusy(false)
