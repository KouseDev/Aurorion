// Setup panel: Microsoft credentials stay exclusively inside the official launcher.
const setupVersion = require('./aurorion-config.json').server.neoForgeVersion
const setupDialog = document.getElementById('aurorionSetupDialog')
const setupFeedback = document.getElementById('aurorionSetupFeedback')
const setupStatus = document.getElementById('aurorionSetupStatus')
const modpackStatus = document.getElementById('aurorionModpackStatus')
const modpackVersion = require('./aurorion-config.json').autoModpack.version
const setupDirectory = document.getElementById('aurorionGameDirectory')
const setupActions = Array.from(setupDialog.querySelectorAll('[data-setup-action]'))
let setupBusy = false

function setSetupFeedback(message, error = false) {
    setupFeedback.textContent = message
    setupFeedback.dataset.error = error ? 'true' : 'false'
}
async function refreshOfficialStatus() {
    setupStatus.textContent = 'Verificando NeoForge...'
    modpackStatus.textContent = 'Verificando AutoModpack...'
    try {
        const status = await ipcRenderer.invoke('aurorion:official-status')
        setupDirectory.textContent = status.gameDirectory
        setupStatus.textContent = !status.supported ? 'Verificação disponível no Windows' :
            status.installed ? `NeoForge ${setupVersion} detectado` : `NeoForge ${setupVersion} ainda não detectado`
        setupStatus.dataset.ready = status.installed ? 'true' : 'false'
        const labels = {
            ready: `AutoModpack ${modpackVersion} verificado`,
            missing: 'AutoModpack ainda não instalado',
            invalid: 'AutoModpack existente inválido',
            conflict: 'Outra versão ou cópia duplicada do AutoModpack'
        }
        modpackStatus.textContent = !status.supported ? 'AutoModpack: instalação guiada no Windows' : labels[status.autoModpack] || 'Não foi possível verificar AutoModpack'
        modpackStatus.dataset.ready = status.autoModpack === 'ready' ? 'true' : 'false'
        const notice = document.getElementById('aurorionLaunchNotice')
        notice.textContent = status.installed && status.autoModpack === 'ready' ? 'NeoForge e AutoModpack detectados · confirme o perfil' : 'Preparação do perfil · sincronização pelo AutoModpack'
    } catch {
        setupStatus.textContent = 'Não foi possível verificar a instalação'
        setupStatus.dataset.ready = 'false'
        modpackStatus.textContent = 'Não foi possível verificar AutoModpack'
        modpackStatus.dataset.ready = 'false'
    }
}
async function showOfficialSetup() {
    if (!setupDialog.open) setupDialog.showModal()
    setSetupFeedback('')
    await refreshOfficialStatus()
}
document.getElementById('aurorionSetupClose').addEventListener('click', () => setupDialog.close())
setupActions.forEach(button => button.addEventListener('click', async () => {
    if (setupBusy) return
    setupBusy = true
    setupActions.forEach(item => { item.disabled = true })
    setSetupFeedback('')
    try {
        const action = button.dataset.setupAction
        if (action === 'refresh') {
            await refreshOfficialStatus()
        } else {
            if (action === 'install-automodpack' || action === 'prepare-launch') {
                setSetupFeedback('Verificando e baixando AutoModpack, se necessário...')
            }
            const result = await ipcRenderer.invoke('aurorion:official-action', action)
            setSetupFeedback(result.message, !result.ok)
            if (action === 'install-automodpack' || action === 'prepare-launch') await refreshOfficialStatus()
        }
    } catch {
        setSetupFeedback('Não foi possível completar a ação. Tente novamente.', true)
    } finally {
        setupBusy = false
        setupActions.forEach(item => { item.disabled = false })
    }
}))
document.getElementById('aurorionCopyIp').addEventListener('click', async event => {
    const button = event.currentTarget
    try {
        const result = await ipcRenderer.invoke('aurorion:official-action', 'copy-ip')
        button.textContent = result.ok ? 'IP copiado' : 'Tentar novamente'
    } catch {
        button.textContent = 'Tentar novamente'
    }
    setTimeout(() => { button.textContent = 'Copiar IP' }, 1800)
})
