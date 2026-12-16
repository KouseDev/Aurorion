// Automatic preparation with no account credentials in the Aurorion renderer.
const setupDialog = document.getElementById('aurorionSetupDialog')
const setupFeedback = document.getElementById('aurorionSetupFeedback')
const setupProgress = document.getElementById('aurorionSetupProgress')
const setupClose = document.getElementById('aurorionSetupClose')
const setupRetry = setupDialog.querySelector('[data-setup-action="prepare-launch"]')
const setupOpen = setupDialog.querySelector('[data-setup-action="official-launcher"]')
const setupDownload = setupDialog.querySelector('[data-setup-action="download-minecraft"]')
const setupSteps = Array.from(setupDialog.querySelectorAll('[data-step]'))
let setupBusy = false
let setupAction = 'prepare-launch'
let directAvailable = false
window.aurorion.getPerformance().then(result => { directAvailable = result.directEnabled }).catch(()=>{})

function renderProgress({ stage, message, percent }) {
    setupFeedback.textContent = message
    setupFeedback.dataset.error = 'false'
    if (Number.isInteger(percent)) setupProgress.value = Math.max(0, Math.min(100, percent))
    else setupProgress.removeAttribute('value')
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
    setupClose.disabled = true
    setupRetry.hidden = setupOpen.hidden = setupDownload.hidden = true
    setupProgress.hidden = false
    renderProgress({ stage: 0, message: 'Verificando a instalação...', percent: null })
    try {
        const result = await window.aurorion.action(setupAction)
        setupFeedback.textContent = result.message
        setupFeedback.dataset.error = result.ok ? 'false' : 'true'
        setupDialog.dataset.state = result.ok ? 'ready' : 'error'
        if (result.ok) {
            setupProgress.value = 100
            setupOpen.hidden = result.independent || !!result.launcherOpened
            if (result.close) setTimeout(() => window.aurorion.action('close-after-game'), 500)
        } else {
            setupRetry.hidden = false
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
    }
}
async function showOfficialSetup(independent = false) {
    independent = independent || directAvailable
    setupAction = independent ? 'prepare-independent' : 'prepare-launch'
    setupSteps[0].lastChild.textContent = independent ? ' Diretórios privados' : ' Minecraft Launcher'
    setupSteps[5].lastChild.textContent = independent ? ' Servidor e desempenho' : ' Perfil Aurorion e servidor'
    document.getElementById('aurorionSetupDisclaimer').textContent = independent
        ? 'Prepare o Minecraft sem launcher oficial. O login independente exige autorização Microsoft.'
        : 'Feche o Minecraft e o launcher oficial antes de atualizar o perfil. Se o launcher não abrir automaticamente, abra pelo menu Iniciar e escolha Aurorion.'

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

const perfDialog = document.getElementById('aurorionPerformanceDialog')
const ramSlider = document.getElementById('aurorionRam')
const lowGraphics = document.getElementById('aurorionLowGraphics')
const closeAfter = document.getElementById('aurorionCloseAfter')
const perfFeedback = document.getElementById('aurorionPerfFeedback')
const perfSave = document.getElementById('aurorionPerformanceSave')
const independentButton = document.getElementById('aurorionIndependent')
const logoutButton = document.getElementById('aurorionLogout')
let perfBusy = false
const renderRam = () => { document.getElementById('aurorionRamValue').textContent = (Number(ramSlider.value)/1024).toLocaleString('pt-BR')+' GB' }
ramSlider.addEventListener('input',renderRam)
document.getElementById('aurorionOpenSettings').addEventListener('click',async () => {
    if (setupBusy) return
    try {
        const {settings,limits,directEnabled} = await window.aurorion.getPerformance()
        ramSlider.min = limits.min; ramSlider.max = limits.max; ramSlider.value = settings.ram
        lowGraphics.checked = settings.lowGraphics; closeAfter.checked = settings.closeAfterLaunch
        document.getElementById('aurorionRamHint').textContent = 'RAM detectada: '+(limits.total/1024).toFixed(1)+' GB. Ponto de partida: '+limits.recommended/1024+' GB. O modpack pode exigir mais.'
        document.getElementById('aurorionDirectStatus').textContent = directEnabled ? 'Login Microsoft disponível. Clique em Jogar para iniciar diretamente.' : 'Login Microsoft ainda pendente. Você pode preparar os arquivos sem o launcher oficial.'
        logoutButton.hidden = !directEnabled
        document.getElementById('user_text').textContent = directEnabled ? 'Conta Microsoft' : 'Login pelo launcher oficial'
        perfFeedback.textContent = ''
        renderRam()
        perfDialog.showModal()
    } catch { perfFeedback.textContent = 'Não foi possível carregar as configurações.'; perfDialog.showModal() }
})
async function savePerformance() {
    if (perfBusy) return false
    perfBusy = true
    perfSave.disabled = independentButton.disabled = true
    try {
        await window.aurorion.savePerformance({ram:Number(ramSlider.value),lowGraphics:lowGraphics.checked,closeAfterLaunch:closeAfter.checked})
        perfFeedback.textContent = 'Configurações salvas.'
        return true
    } catch { perfFeedback.textContent = 'Não foi possível salvar as configurações.';return false }
    finally {perfBusy=false;perfSave.disabled=independentButton.disabled=false}
}
perfSave.addEventListener('click',savePerformance)
document.getElementById('aurorionPerformanceClose').addEventListener('click',()=>{if(!perfBusy)perfDialog.close()})
independentButton.addEventListener('click',async()=>{if(await savePerformance()){perfDialog.close();await showOfficialSetup(true)}})
document.getElementById('aurorionDiagnostics').addEventListener('click',async()=>{const result=await window.aurorion.action('open-diagnostics');perfFeedback.textContent=result.message})
logoutButton.addEventListener('click',async()=>{const result=await window.aurorion.action('logout-direct');perfFeedback.textContent=result.message})
