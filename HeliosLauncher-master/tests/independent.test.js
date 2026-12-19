const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const performance = require('../app/assets/js/performance')
const direct = require('../app/assets/js/directGame')
const microsoft = require('../app/assets/js/microsoftLogin')
const config = require('../app/aurorion-config.json')
const {assertClosed} = require('../app/assets/js/prepareGame')
const fixture = async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-direct-'))
    t.after(()=>fs.rm(root,{force:true,recursive:true}))
    return root
}
test('memory presets leave room for Windows and clamp malformed settings',()=>{
    assert.equal(performance.limits(8*1024**3).recommended,4096)
    assert.equal(performance.limits(16*1024**3).recommended,6144)
    assert.equal(performance.validate({ram:999999},8*1024**3).ram,6144)
    assert.equal(performance.validate({ram:-1},8*1024**3).ram,1024)
    assert.equal(performance.validate(null,8*1024**3).ram,4096)
    assert.deepEqual(performance.memoryArgs({ram:4096}),['-Xms512M','-Xmx4096M','-XX:+UseG1GC'])
})
test('settings persistence and low graphics preserve unrelated options and create backup',async t=>{
    const dir = await fixture(t)
    await performance.save(dir,{ram:2048,lowGraphics:true,closeAfterLaunch:false})
    const settings = await performance.read(dir)
    assert.equal(settings.ram,2048)
    assert.equal(settings.closeAfterLaunch,false)
    const file = path.join(dir,'options.txt')
    await fs.writeFile(file,'music:0.4\nrenderDistance:12\n')
    await performance.graphics(dir,settings)
    assert.match(await fs.readFile(file,'utf8'),/renderDistance:6/)
    assert.match(await fs.readFile(file,'utf8'),/music:0.4/)
    assert.equal(await fs.readFile(file+'.aurorion-backup','utf8'),'music:0.4\nrenderDistance:12\n')
})
test('private launcher files do not overlap official Minecraft installation',async t=>{
    const dir = await fixture(t)
    const paths = direct.directDirs(dir)
    assert.equal(paths.minecraft,path.join(dir,'Aurorion','minecraft'))
    assert.throws(()=>direct.safePath(paths.minecraft,'../outside.jar'))
    assert.throws(()=>direct.safePath(paths.minecraft,'C:/outside.jar'))
    assert.throws(()=>direct.safePath(paths.minecraft,'a\\outside.jar'))
})
test('verified asset repair reuses valid files and rejects hash and host mismatches',async t=>{
    const dir = await fixture(t), file = path.join(dir,'file')
    const payload = Buffer.from('valid bytes')
    const spec = {size:payload.length,sha1:crypto.createHash('sha1').update(payload).digest('hex'),url:'https://resources.download.minecraft.net/aa/test'}
    let calls = 0
    const fetchFile = async ()=>{calls++;return new Response(payload)}
    await direct.download(file,spec,fetchFile)
    await direct.download(file,spec,fetchFile)
    assert.equal(calls,1)
    await fs.writeFile(file,'corrupt')
    await direct.download(file,spec,fetchFile)
    assert.equal(calls,2)
    await assert.rejects(direct.download(file,{...spec,sha1:'0'.repeat(40)},fetchFile),/integridade/)
    await assert.rejects(direct.download(path.join(dir,'bad'),{...spec,url:'https://example.invalid/'},fetchFile),/Origem/)
    assert.equal(await fs.readFile(file,'utf8'),'valid bytes')
})
test('rules choose Windows x64 and merge NeoForge library overrides by classifier',()=>{
    const lib = name=>({name})
    const base = {libraries:[lib('org.test:lib:1'),lib('org.test:lib:1:natives-windows'),lib('org.test:lib:1:natives-windows-arm64'),lib('org.test:lib:1:natives-linux')]}
    const loader = {libraries:[lib('org.test:lib:2')]}
    assert.deepEqual(direct.selectedLibraries(base,loader).map(x=>x.name),['org.test:lib:2','org.test:lib:1:natives-windows'])
    assert.equal(direct.allowed([{action:'allow',os:{name:'linux'}}]),false)
    assert.equal(direct.allowed([{action:'allow'},{action:'disallow',os:{name:'windows'}}]),false)
})
test('launch command rejects unauthenticated sessions and resolves RAM, classpath and server',()=>{
    const prepared = {dirs:{game:'C:/Aurorion/game',minecraft:'C:/Aurorion/minecraft'},settings:{ram:4096},javaExe:'C:/java/bin/java.exe',classpath:['C:/lib.jar'],natives:'C:/natives',assets:'C:/assets',
        vanilla:{assetIndex:{id:'17'},arguments:{jvm:['-cp','${classpath}'],game:['--username','${auth_player_name}','--accessToken','${auth_access_token}','--assetsDir','${assets_root}']}},
        loader:{id:'neoforge-21.1.250',mainClass:'cpw.mods.bootstraplauncher.BootstrapLauncher',arguments:{jvm:['-DlibraryDirectory=${library_directory}'],game:['--launchTarget','forgeclient']}}}
    assert.throws(()=>direct.buildLaunchPlan(prepared,null,config),/sessão/)
    const fake = {uuid:'a'.repeat(32),name:'Fixture',accessToken:'fixture-only-not-a-real-token',expiresAt:Date.now()+60000}
    const plan = direct.buildLaunchPlan(prepared,fake,config)
    assert.equal(plan.mainClass,prepared.loader.mainClass)
    assert.ok(plan.jvm.includes('-Xmx4096M'))
    assert.ok(plan.game.includes(config.server.address))
    assert.ok(plan.game.includes(fake.accessToken))
    assert.ok(!plan.jvm.some(arg=>arg.includes(fake.accessToken)))
    const custom=direct.buildLaunchPlan({...prepared,settings:{ram:4096,resolution:'1600x900'}},fake,config)
    assert.equal(custom.game[custom.game.indexOf('--width')+1],'1600')
    assert.equal(custom.game[custom.game.indexOf('--height')+1],'900')
    assert.equal(plan.game.includes('--width'),false)
    assert.throws(()=>direct.buildLaunchPlan(prepared,{...fake,expiresAt:0},config),/sessão/)
})
test('Microsoft gate requires approved configured client ID; PKCE challenge and state',()=>{
    assert.equal(microsoft.enabled(config),true)
    assert.equal(microsoft.enabled({...config,directLaunchEnabled:false}),false)
    assert.equal(microsoft.enabled({...config,microsoftClientId:''}),false)
    assert.equal(microsoft.enabled({...config,microsoftClientId:'invalid'}),false)
    const {verifier,challenge,state} = microsoft.pkce()
    assert.equal(crypto.createHash('sha256').update(verifier).digest('base64url'),challenge)
    assert.equal(microsoft.stateMatches(state,state),true)
    assert.equal(microsoft.stateMatches(state,'invalid'),false)
})
test('Minecraft token exchange verifies entitlement and profile with synthetic responses',async()=>{
    const replies = [
        {Token:'mock-xbl'}, {Token:'mock-xsts',DisplayClaims:{xui:[{uhs:'mock-user'}]}},
        {access_token:'mock-mc',expires_in:3600}, {items:[{name:'game_minecraft'}]}, {id:'a'.repeat(32),name:'Fixture'}
    ]
    const calls = []
    const mock = async (url,opts)=>{calls.push({url,opts});return Response.json(replies.shift())}
    const session = await microsoft.minecraftSession('mock-ms',mock)
    assert.equal(session.name,'Fixture')
    assert.equal(session.accessToken,'mock-mc')
    assert.equal(calls[4].opts.headers.Authorization,'Bearer mock-mc')
    replies.push({Token:'x'},{Token:'y',DisplayClaims:{xui:[{uhs:'u'}]}},{access_token:'z',expires_in:3600},{items:[]})
    await assert.rejects(microsoft.minecraftSession('mock-ms',mock),/licença/)
})
test('process check blocks managed java runtime instead of arbitrary Java',async t=>{
    const dir = await fixture(t)
    const javaExe = path.join(dir,'Aurorion','runtime','java21','bin','javaw.exe')
    const mock = async exe=>({stdout:exe==='tasklist.exe'?'"javaw.exe","123"':javaExe})
    await assert.rejects(assertClosed(mock,dir,true),/Feche o Minecraft do Aurorion/)
})
test('performance presets adapt to RAM and preserve legacy manual choices',()=>{
    const total=8*1024**3
    assert.equal(performance.validate({preset:'light',ram:16384},total).ram,3072)
    assert.equal(performance.validate({preset:'light'},total).lowGraphics,true)
    assert.equal(performance.validate({preset:'balanced'},total).ram,4096)
    assert.equal(performance.validate({preset:'high'},total).ram,5120)
    assert.equal(performance.validate({ram:3584,lowGraphics:true},total).preset,'custom')
    assert.equal(performance.validate({ram:3584,lowGraphics:true},total).ram,3584)
})
test('login via loopback, refresh, account switch and local logout',async t=>{
    const dir=await fixture(t)
    let browsers=0,refreshes=0
    const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}
    const open=async url=>{
        browsers++
        const params=new URL(url).searchParams
        assert.equal(params.get('client_id'),config.microsoftClientId)
        assert.equal(params.get('code_challenge_method'),'S256')
        const cb=new URL(params.get('redirect_uri'))
        assert.equal(cb.hostname,'localhost')
        assert.equal(cb.pathname,'/aurorion')
        cb.searchParams.set('state','invalid')
        assert.equal((await fetch(cb)).status,400)
        cb.searchParams.set('state',params.get('state'))
        cb.searchParams.set('code','test-only')
        assert.equal((await fetch(cb)).status,200)
    }
    const mock=async(url,opts)=>{
        if(url.endsWith('/token')){
            if(opts.body.get('grant_type')==='refresh_token'){
                assert.equal(opts.body.get('refresh_token'),'fake-refresh')
                refreshes++
            } else assert.equal(opts.body.get('code'),'test-only')
            return Response.json({access_token:'fake-ms',refresh_token:'fake-refresh'})
        }
        if(url.endsWith('/authenticate'))return Response.json({Token:'mock-xbl'})
        if(url.endsWith('/authorize'))return Response.json({Token:'mock-xsts',DisplayClaims:{xui:[{uhs:'fixture'}]}})
        if(url.endsWith('/login_with_xbox'))return Response.json({access_token:'fixture-only-test-session',expires_in:3600})
        if(url.endsWith('/mcstore'))return Response.json({items:[{name:'product_minecraft'}]})
        return Response.json({id:'a'.repeat(32),name:'Player'+browsers})
    }
    const login=change=>microsoft.login(config,dir,storage,open,mock,change)
    assert.equal((await login()).name,'Player1')
    assert.equal((await login()).name,'Player1')
    assert.equal(refreshes,1)
    assert.equal((await login(true)).name,'Player2')
    await microsoft.logout(dir)
    assert.equal((await login()).name,'Player3')
})
