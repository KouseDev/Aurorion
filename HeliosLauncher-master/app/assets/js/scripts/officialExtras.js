;(()=>{
    const api=window.aurorion,el=id=>document.getElementById(id)
    const newsList=el('aurorionNewsList'),eventsList=el('aurorionEventsList'),newsFeedback=el('aurorionNewsFeedback'),newsRefresh=el('aurorionNewsRefresh')
    const urls={site:'https://aurorionstudios.cloud/',events:'https://aurorionstudios.cloud/eventos',wiki:'https://aurorionstudios.cloud/wiki',discord:'https://discord.gg/63VTffYqby'}
    const labels={site:'Site oficial',events:'Ver eventos',wiki:'Abrir wiki',discord:'Discord'}
    let newsBusy=false,newsLoaded=false,storageBusy=false,storageLoaded=false
    function tab(name){
        for(const button of document.querySelectorAll('[data-news-tab]'))button.setAttribute('aria-pressed',String(button.dataset.newsTab===name))
        for(const pane of document.querySelectorAll('[data-news-pane]'))pane.hidden=pane.dataset.newsPane!==name
        newsRefresh.hidden=name==='history'
        newsFeedback.hidden=name==='history'
    }
    function makeCard(item){
        const card=document.createElement('article'),title=document.createElement('h2'),text=document.createElement('p'),link=document.createElement('button')
        card.className='panel';card.dataset.newsId=item.id;title.textContent=item.title;text.textContent=item.text
        link.type='button';link.className='secondary';link.textContent=labels[item.link]+' ↗'
        link.addEventListener('click',()=>api.openLink(urls[item.link]).catch(()=>{newsFeedback.textContent='Não foi possível abrir o link.'}))
        card.append(title,text,link);return card
    }
    function renderNews(data){
        // Event entries live exclusively in the Events tab, never on Home or the general list.
        newsList.replaceChildren(...data.items.filter(item=>item.link!=='events').map(makeCard))
        eventsList.replaceChildren(...data.items.filter(item=>item.link==='events').map(makeCard))
        if(!eventsList.children.length){const p=document.createElement('p');p.textContent='Nenhum evento listado no feed. Consulte a página oficial.';eventsList.append(p)}
        newsFeedback.textContent=data.source==='remote'?'Feed do launcher atualizado.':data.source==='fallback'?'Sem conexão · exibindo conteúdo local.':'Conteúdo local · atualize se desejar.'
        newsLoaded=true
    }
    async function loadNews(refresh=false){
        if(newsBusy)return
        newsBusy=true;newsRefresh.disabled=true;newsFeedback.textContent='Carregando…'
        try{renderNews(await api.getNews(refresh))}
        catch{newsFeedback.textContent='Não foi possível carregar as novidades.'}
        finally{newsBusy=false;newsRefresh.disabled=false}
    }
    document.addEventListener('aurorion:page',event=>{if(event.detail==='news'&&!newsLoaded)void loadNews()})
    for(const button of document.querySelectorAll('[data-news-tab]'))button.addEventListener('click',()=>tab(button.dataset.newsTab))
    el('aurorionHomeEvents').addEventListener('click',()=>{window.aurorionUI.showPage('news');tab('events')})
    newsRefresh.addEventListener('click',()=>loadNews(true))
    const list=el('aurorionStorageList'),total=el('aurorionStorageTotal'),feedback=el('aurorionStorageFeedback'),recalc=el('aurorionStorageRefresh')
    function bytes(size){
        if(size>=1024**3)return (size/1024**3).toLocaleString('pt-BR',{maximumFractionDigits:2})+' GB'
        if(size>=1024**2)return (size/1024**2).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB'
        if(size>=1024)return Math.round(size/1024)+' KB'
        return size+' B'
    }
    async function loadStorage(){
        if(storageBusy)return
        storageBusy=true;recalc.disabled=true;feedback.textContent='Medindo espaço em disco…';list.replaceChildren();total.textContent='—'
        try{
            const result=await api.storage()
            total.textContent=(result.partial?'Pelo menos ':'')+bytes(result.total)
            const entries=result.sections.flatMap(item=>{
                const name=document.createElement('dt'),size=document.createElement('dd')
                name.textContent=item.label;size.textContent=(item.partial?'≥ ':'')+bytes(item.bytes)
                return [name,size]
            })
            list.replaceChildren(...entries)
            storageLoaded=true
            feedback.textContent=result.partial?'Medição parcial: limite ou arquivo inacessível.':'Tamanho lógico aproximado dos arquivos.'
        }catch{feedback.textContent='Não foi possível medir o armazenamento.'}
        finally{storageBusy=false;recalc.disabled=false}
    }
    document.addEventListener('aurorion:settings-tab',event=>{if(event.detail==='storage'&&!storageLoaded)void loadStorage()})
    recalc.addEventListener('click',loadStorage)
})()
