const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {EventEmitter}=require('node:events')
const startup=require('../app/assets/js/gameStartup')
const direct=require('../app/assets/js/directGame')
const performance=require('../app/assets/js/performance')
const microsoft=require('../app/assets/js/microsoftLogin')
const config=require('../app/aurorion-config.json')
async function temp(t){
    const game=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-start-'))
    t.after(()=>fs.rm(game,{recursive:true,force:true}))
    await fs.mkdir(path.join(game,'logs'))
    return game
}
function child(){
    const c=new EventEmitter()
    c.exitCode=null;c.signalCode=null;c.pid=123;c.unref=()=>{c.released=true}
    return c
}
test('startup waits for new client readiness and observes premature exit',async()=>{
    const c=child()
    const observation=startup.observe(c,async()=>'',{maxMs:200,pollMs:5})
    setTimeout(()=>{c.exitCode=1;c.emit('exit',1,null)},20)
    assert.deepEqual(await observation,{exited:true,code:1,signal:null})
    assert.equal(c.listenerCount('exit'),0)
    const good=child()
    assert.deepEqual(await startup.observe(good,async()=>'[Render thread/INFO] [minecraft/ConnectScreen]: Connecting to server',{maxMs:200,pollMs:5,settleMs:10}),{exited:false,ready:true})
    assert.deepEqual(await startup.observe(child(),async()=>'',{maxMs:15,pollMs:5}),{exited:false,ready:false})
})
test('diagnostics ignore stale logs and expose only fixed error category, never log contents',async t=>{
    const game=await temp(t),file=startup.latest(game)
    await fs.writeFile(file,'OutOfMemoryError old session')
    const previous=await startup.snapshot(file),started=Date.now()
    assert.equal(await startup.newLog(game,previous,started),'')
    assert.equal((await startup.describeExit(game,previous,started,1,null)).cause,'no-log')
    await fs.appendFile(file,'\njava.lang.OutOfMemoryError: Java heap space\nsecret-token-value\n')
    const result=await startup.describeExit(game,previous,started,1,null)
    assert.equal(result.cause,'heap')
    assert.match(result.message,/memória/)
    assert.doesNotMatch(JSON.stringify(result),/secret-token-value/)
})
test('large native error report is sampled at both head and tail',async t=>{
    const game=await temp(t)
    const started=Date.now()
    await fs.writeFile(path.join(game,'hs_err_pid123.log'),'There is insufficient memory for the Java Runtime Environment\n'+ 'x'.repeat(300000))
    const result=await startup.describeExit(game,null,started,-1,null)
    assert.equal(result.cause,'native-memory')
    assert.equal(result.exit,'-1')
})
test('game launch catches crash, safely classifies it, retains non-secret JVM args only',async t=>{
    const game=await temp(t),c=child()
    const plan={cwd:game,javaExe:path.join(game,'java.exe'),jvm:['-Xmx4096M'],mainClass:'example.Main',game:['--accessToken','fixture-only-secret']}
    const spawn=(exe,args,options)=>{
        assert.equal(options.detached,true)
        assert.equal(options.stdio,'ignore')
        assert.ok(args.includes('fixture-only-secret'))
        queueMicrotask(()=>c.emit('spawn'))
        setTimeout(async()=>{
            await fs.writeFile(startup.latest(game),'MixinApplyError fixture-only-secret')
            c.exitCode=1;c.emit('exit',1,null)
        },20)
        return c
    }
    await assert.rejects(direct.spawnGame(plan,spawn,{observeOptions:{maxMs:200,pollMs:5}}),error=>{
        assert.deepEqual(error.gameExit,{cause:'mixin',exit:'1'})
        assert.doesNotMatch(error.message,/fixture-only-secret/)
        return true
    })
    assert.equal(c.released,true)
    assert.doesNotMatch(await fs.readFile(path.join(game,'aurorion-jvm.args'),'utf8'),/fixture-only-secret/)
})
test('graphics preserve in-game options until the selected preset changes',async t=>{
    const game=await temp(t)
    const options=path.join(game,'options.txt')
    await performance.graphics(game,{preset:'balanced'})
    await fs.writeFile(options,'renderDistance:10\nmusic:0.3\n')
    await performance.graphics(game,{preset:'balanced'})
    assert.equal(await fs.readFile(options,'utf8'),'renderDistance:10\nmusic:0.3\n')
    await performance.graphics(game,{preset:'light'})
    assert.match(await fs.readFile(options,'utf8'),/renderDistance:6/)
    assert.match(await fs.readFile(options,'utf8'),/music:0.3/)
    await fs.rm(options)
    await performance.graphics(game,{preset:'light'})
    assert.match(await fs.readFile(options,'utf8'),/renderDistance:6/)
})
test('automatic transfers back off when memory is low, explicit configuration still works',()=>{
    const GB=1024**3
    assert.equal(performance.downloadConcurrency({downloadConcurrency:'auto'},8*GB,GB),1)
    assert.equal(performance.downloadConcurrency({downloadConcurrency:'auto'},8*GB,2*GB),2)
    assert.equal(performance.downloadConcurrency({downloadConcurrency:'auto'},8*GB,4*GB),3)
    assert.equal(performance.downloadConcurrency({downloadConcurrency:'auto'},32*GB,8*GB),5)
    assert.equal(performance.downloadConcurrency({downloadConcurrency:4},8*GB,GB),4)
})
test('silent refresh without saved account never opens a browser',async t=>{
    const appData=await temp(t)
    const storage={isEncryptionAvailable:()=>true,decryptString:()=>{throw Error('no saved session')}}
    const unexpected=()=>assert.fail('unexpected browser/network')
    assert.equal(await microsoft.login(config,appData,storage,unexpected,unexpected,false,{interactive:false}),null)
})
test('cancel OAuth loopback promptly and never exchange a code',async()=>{
    const controller=new AbortController()
    const opened=url=>{
        assert.equal(new URL(url).hostname,'login.microsoftonline.com')
        controller.abort()
    }
    await assert.rejects(microsoft.authorize(config,opened,()=>assert.fail('unexpected exchange'),controller.signal),/Login cancelado/)
})
