;(()=>{
    const api=window.aurorion,el=id=>document.getElementById(id)
    const news=el('aurorionNewsDialog'),storage=el('aurorionStorageDialog')
    const newsTab=el('aurorionNewsTab'),historyTab=el('aurorionHistoryTab')
    const newsList=el('aurorionNewsList'),newsFeedback=el('aurorionNewsFeedback'),newsRefresh=el('aurorionNewsRefresh')
    const urls={site:'https://aurorionstudios.cloud/',events:'https://aurorionstudios.cloud/eventos',wiki:'https://aurorionstudios.cloud/wiki',discord:'https://discord.gg/63VTffYqby'}
    const labels={site:'Site oficial',events:'Ver eventos',wiki:'Abrir wiki',discord:'Discord'}
    let newsBusy=false,newsLoaded=false,storageBusy=false
    function tab(history){
        newsTab.setAttribute('aria-pressed',String(!history));historyTab.setAttribute('aria-pressed',String(history))
        el('aurorionNewsSection').hidden=history;el('aurorionHistorySection').hidden=!history
    }
    function renderNews(data){
        const cards=data.items.map(item=>{
            const card=document.createElement('article'),title=document.createElement('h3'),text=document.createElement('p'),link=document.createElement('button')
            card.className='aurorion-news-card';title.textContent=item.title;text.textContent=item.text
            link.type='button';link.className='aurorion-inline-button';link.textContent=labels[item.link]+' ↗'
            link.addEventListener('click',()=>api.openLink(urls[item.link]).catch(()=>{newsFeedback.textContent='Não foi possível abrir o link.'}))
            card.append(title,text,link);return card
        })
        newsList.replaceChildren(...cards)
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
    el('aurorionOpenNews').addEventListener('click',()=>{if(!news.open){tab(false);news.showModal();if(!newsLoaded)void loadNews()}})
    el('aurorionNewsClose').addEventListener('click',()=>news.close())
    newsTab.addEventListener('click',()=>tab(false));historyTab.addEventListener('click',()=>tab(true))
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
            feedback.textContent=result.partial?'Medição parcial: limite ou arquivo inacessível.':'Tamanho lógico aproximado dos arquivos.'
        }catch{feedback.textContent='Não foi possível medir o armazenamento.'}
        finally{storageBusy=false;recalc.disabled=false}
    }
    el('aurorionOpenStorage').addEventListener('click',()=>{if(!storage.open){storage.showModal();void loadStorage()}})
    el('aurorionStorageClose').addEventListener('click',()=>storage.close())
    recalc.addEventListener('click',loadStorage)
})()
