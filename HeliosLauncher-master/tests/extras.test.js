const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const news=require('../app/assets/js/news')
const {inspectStorage}=require('../app/assets/js/storage')
const performance=require('../app/assets/js/performance')
const {updateProfile}=require('../app/assets/js/prepareGame')
const {render}=require('../scripts/render-view.cjs')
const config=require('../app/aurorion-config.json')
async function tmp(fn){
    const root=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-extras-'))
    try{await fn(root)}finally{await fs.rm(root,{recursive:true,force:true})}
}
test('news accepts only bounded text and fixed destination keys; refresh is explicit and falls back offline',async()=>{
    const data={items:[{id:'update',title:'Novidades',text:'Anúncio',link:'events'}]}
    assert.equal(news.local().source,'local')
    assert.equal(news.local().items.length,3)
    const loaded=await news.refresh(async(url,opts)=>{
        assert.equal(url,news.FEED);assert.equal(opts.redirect,'error')
        return new Response(JSON.stringify(data),{status:200})
    })
    assert.deepEqual(loaded,{items:data.items,source:'remote'})
    assert.throws(()=>news.validate({items:[{...data.items[0],link:'https://unknown.example'}]}))
    assert.throws(()=>news.validate({items:[...data.items,...data.items]}))
    for(const invalid of ['{}','x'.repeat(news.MAX_BYTES+1),JSON.stringify({items:[{...data.items[0],title:'a'.repeat(101)}]})]){
        const result=await news.refresh(async()=>new Response(invalid))
        assert.equal(result.source,'fallback')
        assert.deepEqual(result.items,news.local().items)
    }
    assert.equal((await news.refresh(async()=>{throw Error('offline')})).source,'fallback')
})
test('storage excludes shared Minecraft and symlinks; categories do not double count mods',()=>tmp(async root=>{
    for(const [relative,bytes] of [['Aurorion/minecraft/assets/file',11],['Aurorion/runtime/java/file',13],['Aurorion/game/mods/file.jar',17],['Aurorion/game/saves/world',19],['Aurorion/appearance/background.jpg',23],['.minecraft/shared',500]]){
        const file=path.join(root,relative);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,Buffer.alloc(bytes))
    }
    await fs.symlink(path.join(root,'.minecraft'),path.join(root,'Aurorion','game','outside'),'junction')
    const result=await inspectStorage(root)
    assert.equal(result.total,83)
    assert.deepEqual(result.sections.map(s=>s.bytes),[11,13,17,19,23])
    assert.equal(result.partial,false)
    assert.equal((await inspectStorage(root,{maxEntries:1})).partial,true)
    assert.equal(await fs.stat(path.join(root,'.minecraft','shared')).then(s=>s.size),500)
}))
test('display preferences validate and persist; managed profile and isolated options are updated',()=>tmp(async root=>{
    const settings=await performance.save(root,{preset:'custom',resolution:'1280x720',displayMode:'fullscreen',closeAfterOfficial:true})
    assert.equal((await performance.read(root)).resolution,'1280x720')
    assert.equal(settings.closeAfterOfficial,true)
    assert.equal(performance.validate({resolution:'9999x9999',displayMode:'bad',closeAfterOfficial:'yes'}).resolution,'default')
    assert.equal(performance.validate({displayMode:'bad'}).displayMode,'default')
    assert.equal(performance.validate({closeAfterOfficial:'yes'}).closeAfterOfficial,false)
    const game=path.join(root,'game');await fs.mkdir(game)
    await fs.writeFile(path.join(game,'options.txt'),'fullscreen:false\nkey_key.forward:key.keyboard.w\n')
    await performance.graphics(game,settings)
    assert.match(await fs.readFile(path.join(game,'options.txt'),'utf8'),/fullscreen:true/)
    assert.match(await fs.readFile(path.join(game,'options.txt'),'utf8'),/key_key.forward:key.keyboard.w/)
    const data={profiles:{unrelated:{name:'Unrelated',resolution:{width:400,height:300}}}}
    const id=updateProfile(data,{game},config.server,path.join(root,'java.exe'),undefined,settings)
    assert.deepEqual(data.profiles[id].resolution,{width:1280,height:720})
    updateProfile(data,{game},config.server,path.join(root,'java.exe'),undefined,performance.validate({resolution:'default'}))
    assert.equal(data.profiles[id].resolution,undefined)
    assert.deepEqual(data.profiles.unrelated.resolution,{width:400,height:300})
}))
test('new controls exist in rendered safe UI, without remote assets or extra runtime libraries',async()=>{
    const html=await render()
    for(const id of ['aurorionOpenNews','aurorionNewsPage','aurorionHistoryTab','aurorionStorageList','aurorionGallery','aurorionReduceMotion','aurorionResolution','aurorionDisplayMode','aurorionServerIndicator','aurorionEventsTab','aurorionEventsList','aurorionDownloadConcurrency']){
        assert.match(html,new RegExp('id="'+id+'"'))
    }
    const home=html.split('id="landingContainer"')[1].split('id="aurorionNewsPage"')[0]
    assert.doesNotMatch(home,/aurorionRam|Eventos de Aurorion|<h2>Novidades<\/h2>/)
    assert.match(home,/aurorionHomeEvents|Comunidade/)
    assert.match(html,/connect-src 'none'/)
    assert.match(html,/officialExtras\.js/)
})

test('managed download concurrency supports explicit limits and automatic defaults',()=>tmp(async root=>{
    assert.equal(performance.validate({downloadConcurrency:0}).downloadConcurrency,'auto')
    assert.equal(performance.validate({downloadConcurrency:6}).downloadConcurrency,'auto')
    assert.equal(performance.validate({downloadConcurrency:'3'}).downloadConcurrency,'auto')
    await performance.save(root,{downloadConcurrency:2})
    assert.equal((await performance.read(root)).downloadConcurrency,2)
    assert.equal(performance.downloadConcurrency({downloadConcurrency:2}),2)
    assert.ok(performance.downloadConcurrency({downloadConcurrency:'auto'},4*1024**3)>=1)
    assert.ok(performance.downloadConcurrency({downloadConcurrency:'auto'},32*1024**3)<=5)
}))
