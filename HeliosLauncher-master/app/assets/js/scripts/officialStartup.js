// This view is rendered directly, with no loading gate and no legacy account state.
;(() => {
    const play = document.getElementById('launch_button')
    const notice = document.getElementById('aurorionLaunchNotice')
    const count = document.getElementById('player_count')
    const label = document.getElementById('landingPlayerLabel')
    const api = window.aurorion
    if (!api || typeof showOfficialSetup !== 'function') {
        notice.textContent = 'Não foi possível inicializar os controles. Feche e reabra o Aurorion.'
        count.textContent = 'Indisponível'
        return
    }

    for (const [selector, action] of [['.fCb', 'close'], ['.fMb', 'minimize'], ['.fRb', 'maximize']]) {
        document.querySelectorAll(selector).forEach(button => {
            button.addEventListener('click', () => api.windowAction(action).catch(console.error))
        })
    }
    document.querySelectorAll('a[href^="https://"]').forEach(link => {
        link.addEventListener('click', event => {
            event.preventDefault()
            api.openLink(link.href.replace(/\/$/, '')).catch(console.error)
        })
    })
    play.addEventListener('click', () => {
        showOfficialSetup().catch(() => {
            notice.textContent = 'Não foi possível preparar o jogo. Tente novamente.'
        })
    })
    play.disabled = false
    notice.textContent = 'AutoModpack · sincronização pelo servidor'
    document.body.dataset.startup = 'ready'

    async function refreshStatus() {
        let timer
        try {
            const result = await Promise.race([
                api.serverStatus(),
                new Promise(resolve => { timer = setTimeout(() => resolve(null), 5000) })
            ])
            if (result && Number.isInteger(result.online) && Number.isInteger(result.max)) {
                label.textContent = 'JOGADORES'
                count.textContent = result.online + '/' + result.max
            } else {
                label.textContent = 'SERVIDOR'
                count.textContent = 'Sem resposta'
            }
        } catch {
            label.textContent = 'SERVIDOR'
            count.textContent = 'Sem resposta'
        } finally {
            clearTimeout(timer)
        }
    }
    // Network status is optional, and cannot block interaction.
    refreshStatus()
    setInterval(refreshStatus, 300000)
})()
