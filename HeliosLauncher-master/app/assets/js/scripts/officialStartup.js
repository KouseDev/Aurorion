// This view is rendered directly, with no loading gate and no legacy account state.
;(() => {
    const play = document.getElementById('launch_button')
    const notice = document.getElementById('aurorionLaunchNotice')
    const count = document.getElementById('player_count')
    const label = document.getElementById('landingPlayerLabel')
    const api = window.aurorion
    const indicator=document.getElementById('aurorionServerIndicator'),serverText=document.getElementById('aurorionServerText')
    function showStatus(state,text){indicator.dataset.state=state;serverText.textContent=text}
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
            api.openLink(link.href).catch(console.error)
        })
    })
    play.addEventListener('click', () => {
        showOfficialSetup().catch(() => {
            notice.textContent = 'Não foi possível preparar o jogo. Tente novamente.'
        })
    })
    play.disabled = false
    notice.textContent = 'Entre no mundo de Aurorion'
    document.body.dataset.startup = 'ready'

    let lastStatusCheck=0
    let checking=false
    async function refreshStatus() {
        if(document.visibilityState==='hidden'||checking)return
        checking=true
        lastStatusCheck=Date.now()
        let timer
        try {
            const result = await Promise.race([
                api.serverStatus(),
                new Promise(resolve => { timer = setTimeout(() => resolve(null), 5000) })
            ])
            if (result && Number.isInteger(result.online) && Number.isInteger(result.max)) {
                showStatus('online','Online')
                label.textContent = 'JOGADORES'
                count.textContent = result.online + '/' + result.max
            } else {
                showStatus('unreachable','Sem resposta')
                label.textContent = 'SERVIDOR'
                count.textContent = '—'
            }
        } catch {
            showStatus('unreachable','Sem resposta')
            label.textContent = 'SERVIDOR'
            count.textContent = '—'
        } finally {
            clearTimeout(timer)
            checking=false
        }
    }
    // Network status is optional, and cannot block interaction.
    refreshStatus()
    setInterval(refreshStatus, 300000)
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastStatusCheck>=300000)refreshStatus()})
})()
