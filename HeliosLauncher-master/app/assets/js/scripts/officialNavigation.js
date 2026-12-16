;(()=>{
    const pages=Array.from(document.querySelectorAll('[data-view]'))
    let current='home'
    function showPage(name){
        if(!pages.some(page=>page.dataset.view===name))return
        const changed=current!==name
        current=name
        for(const page of pages)page.hidden=page.dataset.view!==name
        for(const button of document.querySelectorAll('.nav-button')){
            const active=button.dataset.page===name
            button.classList.toggle('active',active)
            if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')
        }
        if(changed)document.querySelector('.workspace').scrollTop=0
        document.dispatchEvent(new CustomEvent('aurorion:page',{detail:name}))
    }
    function settingsTab(name){
        if(!document.querySelector('[data-settings-pane="'+name+'"]'))return
        for(const pane of document.querySelectorAll('[data-settings-pane]'))pane.hidden=pane.dataset.settingsPane!==name
        for(const button of document.querySelectorAll('[data-settings-tab]'))button.setAttribute('aria-pressed',String(button.dataset.settingsTab===name))
        document.dispatchEvent(new CustomEvent('aurorion:settings-tab',{detail:name}))
    }
    for(const button of document.querySelectorAll('[data-page]'))button.addEventListener('click',()=>showPage(button.dataset.page))
    for(const button of document.querySelectorAll('[data-settings-tab]'))button.addEventListener('click',()=>settingsTab(button.dataset.settingsTab))
    window.aurorionUI=Object.freeze({showPage,settingsTab,currentPage:()=>current})
})()
