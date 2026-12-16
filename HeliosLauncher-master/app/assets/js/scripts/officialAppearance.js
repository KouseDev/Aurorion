// Only the selected optimized static image is decoded; gallery entries are text.
;(() => {
    const api=window.aurorion, imageInfo=window.aurorionImageInfo
    const el=id=>document.getElementById(id)
    const page=el('aurorionAppearancePage'),hero=el('aurorionHeroImage'),motionSettings=el('aurorionReduceMotionSettings')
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
        root.style.setProperty('--hero-shade',(.48+.5*state.shade/100).toFixed(3))
        // WCAG contrast chooses a legible button label with any user accent.
        if(customAccent){
            const rgb=state.accent.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
            const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]
            root.style.setProperty('--primary-ink',luminance>.179?'#000000':'#ffffff')
        }else root.style.removeProperty('--primary-ink')
        el('aurorionShadeValue').textContent=state.shade+'%'
    }
    function syncControls(){
        accent.value=applied.accent;panel.value=applied.panel;shade.value=applied.shade;motion.checked=motionSettings.checked=applied.reduceMotion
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
        if(url)hero.style.backgroundImage='url('+JSON.stringify(url)+')'
        else hero.style.removeProperty('background-image')
        syncControls()
    }
    const ready=api.getAppearance().then(applyState).catch(()=>syncControls()).finally(()=>setBusy(false))
    function setBusy(value){
        busy=value
        for(const control of page.querySelectorAll('button,input,select'))control.disabled=value
        motionSettings.disabled=value
        el('aurorionClearBackground').disabled=value||!applied.backgroundUrl
        remove.disabled=value||applied.activeBackground===null
        el('aurorionChooseBackground').disabled=value||applied.backgrounds.length>=applied.maxBackgrounds
    }
    setBusy(true)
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
    document.addEventListener('aurorion:page',async event=>{
        if(event.detail==='appearance'){await ready;syncControls()}
    })
    motionSettings.addEventListener('change',async()=>{
        const value=motionSettings.checked
        await ready
        motion.checked=value
        await mutate(()=>api.saveAppearance(colors()),'Aparência salva.')
        el('aurorionPerfFeedback').textContent=applied.reduceMotion===value?'Preferência de movimento salva.':'Não foi possível salvar a preferência de movimento.'
    })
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
