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
        const result = await window.aurorion.action('prepare-launch')
        setupFeedback.textContent = result.message
        setupFeedback.dataset.error = result.ok ? 'false' : 'true'
        setupDialog.dataset.state = result.ok ? 'ready' : 'error'
        if (result.ok) {
            setupProgress.value = 100
            setupOpen.hidden = !!result.launcherOpened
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
async function showOfficialSetup() {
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
            setupFeedback.textContent = result.message + (button === setupOpen ? ' Feche-o antes de tentar novamente.' : '')
            setupFeedback.dataset.error = result.ok ? 'false' : 'true'
        } catch { setupFeedback.textContent = 'Não foi possível abrir. Tente novamente.' }
        finally { button.disabled = false }
    })
}
