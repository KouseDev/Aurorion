// Only the selected optimized static image is decoded; gallery entries are text.
;(() => {
    const api=window.aurorion, imageInfo=window.aurorionImageInfo
    const el=id=>document.getElementById(id)
    const dialog=el('aurorionAppearanceDialog'), settingsDialog=el('aurorionPerformanceDialog')
    const file=el('aurorionBackgroundFile'), accent=el('aurorionAccent'), panel=el('aurorionPanel'), shade=el('aurorionShade')
    const feedback=el('aurorionAppearanceFeedback'),gallery=el('aurorionGallery'),motion=el('aurorionReduceMotion'),remove=el('aurorionRemoveBackground')
    const defaultSettings={accent:'#a78bfa',panel:'#171127',shade:50,reduceMotion:false,backgroundUrl:null,activeBackground:null,backgrounds:[],maxBackgrounds:8}
    let applied={...defaultSettings}, busy=false
    const colors=()=>({accent:accent.value,panel:panel.value,shade:Number(shade.value),reduceMotion:motion.checked})
    const root=document.documentElement
    function applyColors(state){
        const customAccent=state.accent!==defaultSettings.accent, customPanel=state.panel!==defaultSettings.panel
        root.toggleAttribute('data-reduce-motion',state.reduceMotion===true)
        root.toggleAttribute('data-custom-accent',customAccent)
        root.toggleAttribute('data-custom-panel',customPanel)
        root.toggleAttribute('data-custom-shade',state.shade!==50)
        if(customAccent)root.style.setProperty('--appearance-accent',state.accent)
        else root.style.removeProperty('--appearance-accent')
        if(customPanel)root.style.setProperty('--appearance-panel-color',state.panel)
        else root.style.removeProperty('--appearance-panel-color')
        const t=state.shade/50
        const mix=(low,mid,high)=>(t<=1?low+(mid-low)*t:mid+(high-mid)*(t-1)).toFixed(3)
        root.style.setProperty('--shade-left',mix(.64,.90,.97))
        root.style.setProperty('--shade-middle',mix(.24,.48,.86))
        root.style.setProperty('--shade-right',mix(.02,.08,.55))
        el('aurorionShadeValue').textContent=state.shade+'%'
    }
    function syncControls(){
        accent.value=applied.accent;panel.value=applied.panel;shade.value=applied.shade;motion.checked=applied.reduceMotion
        gallery.replaceChildren(new Option('Fundo padrão',''),...applied.backgrounds.map(b=>new Option(b.label,String(b.id))))
        gallery.value=applied.activeBackground===null?'':String(applied.activeBackground)
        remove.disabled=busy||applied.activeBackground===null
        el('aurorionChooseBackground').disabled=busy||applied.backgrounds.length>=applied.maxBackgrounds
        el('aurorionGalleryHint').textContent=applied.backgrounds.length+'/'+applied.maxBackgrounds+' fundos salvos · JPG, PNG ou WebP até 12 MB. Otimização automática.'
        applyColors(applied)
        el('aurorionBackgroundState').textContent=applied.backgroundUrl?'Imagem personalizada':'Imagem padrão'
        el('aurorionClearBackground').disabled=busy||!applied.backgroundUrl
    }
    async function applyState(state){
        // Confirm a saved local image is still readable. Failure leaves the original cover.
        let url=state.backgroundUrl
        if(url&&url!==applied.backgroundUrl){
            try{
                const img=new Image()
                img.src=url
                await img.decode()
                if(img.naturalWidth>imageInfo.MAX_WIDTH||img.naturalHeight>imageInfo.MAX_HEIGHT)throw new Error('Imagem inválida')
            }catch{url=null}
        }
        applied={...state,backgroundUrl:url}
        if(url)document.body.style.backgroundImage='url('+JSON.stringify(url)+')'
        else document.body.style.removeProperty('background-image')
        syncControls()
    }
    const ready=api.getAppearance().then(applyState).catch(()=>syncControls())
    function setBusy(value){
        busy=value
        for(const control of dialog.querySelectorAll('button,input,select'))control.disabled=value
        el('aurorionClearBackground').disabled=value||!applied.backgroundUrl
        remove.disabled=value||applied.activeBackground===null
        el('aurorionChooseBackground').disabled=value||applied.backgrounds.length>=applied.maxBackgrounds
    }
    async function mutate(action,message){
        if(busy)return
        setBusy(true)
        feedback.textContent='Salvando...'
        try{
            await applyState(await action())
            feedback.textContent=message
        }catch(error){
            syncControls()
            feedback.textContent='Não foi possível salvar. '+(error instanceof Error&&error.message.startsWith('Escolha')?error.message:'Tente novamente com uma imagem válida.')
        }finally{setBusy(false)}
    }
    el('aurorionOpenAppearance').addEventListener('click',async()=>{
        await ready
        if(!settingsDialog.open||dialog.open)return
        settingsDialog.close()
        syncControls()
        feedback.textContent=''
        dialog.showModal()
    })
    function close(){
        if(busy)return
        dialog.close()
        settingsDialog.showModal()
    }
    el('aurorionAppearanceClose').addEventListener('click',close)
    el('aurorionAppearanceDone').addEventListener('click',close)
    dialog.addEventListener('cancel',event=>{event.preventDefault();close()})
    for(const input of [accent,panel,shade,motion]){
        input.addEventListener('input',()=>applyColors(colors()))
        input.addEventListener('change',()=>mutate(()=>api.saveAppearance(colors()),'Aparência salva.'))
    }
    el('aurorionChooseBackground').addEventListener('click',()=>file.click())
    file.addEventListener('change',()=>{
        const selected=file.files?.[0]
        file.value=''
        if(!selected||busy)return
        void mutate(async()=>{
            if(selected.size>imageInfo.MAX_SOURCE_BYTES)throw new Error('Escolha uma imagem de até 12 MB.')
            imageInfo.inspect(new Uint8Array(await selected.arrayBuffer()))
            const bitmap=await createImageBitmap(selected)
            const canvas=document.createElement('canvas')
            try{
                const size=imageInfo.fit(bitmap.width,bitmap.height)
                canvas.width=size.width;canvas.height=size.height
                const ctx=canvas.getContext('2d',{alpha:false})
                ctx.fillStyle='#100b21';ctx.fillRect(0,0,size.width,size.height)
                ctx.drawImage(bitmap,0,0,size.width,size.height)
                const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84))
                if(!blob)throw new Error('Imagem inválida')
                return await api.setBackground(new Uint8Array(await blob.arrayBuffer()))
            }finally{bitmap.close();canvas.width=canvas.height=0}
        },'Plano de fundo atualizado.')
    })
    gallery.addEventListener('change',()=>{const id=gallery.value?Number(gallery.value):null;void mutate(()=>api.selectBackground(id),'Fundo selecionado.')})
    remove.addEventListener('click',()=>{const id=applied.activeBackground;if(id!==null)void mutate(()=>api.removeBackground(id),'Fundo removido.')})
    el('aurorionClearBackground').addEventListener('click',()=>mutate(()=>api.clearBackground(),'Fundo padrão restaurado.'))
    el('aurorionResetAppearance').addEventListener('click',()=>mutate(()=>api.resetAppearance(),'Aparência original restaurada; fundos salvos mantidos.'))
})()
