// Network CI test: prepare the real independent runtime, but never launch with
// test credentials or contact authentication servers.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const config = require('../app/aurorion-config.json')
const direct = require('../app/assets/js/directGame')
const autoModpack = require('../app/assets/js/automodpack')
;(async()=>{
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-direct-ci-'))
    try {
        let last = ''
        const prepared = await direct.prepareIndependent(dir,config,({stage,message,percent})=>{
            const label = stage+' '+message
            if (last!==label || (percent!==null && percent%20===0)) console.log(label,percent??'')
            last = label
        },{checkClosed:async()=>{}})
        assert.equal(await autoModpack.status(prepared.dirs.mods,config.autoModpack),'ready')
        assert.equal(await fs.stat(prepared.javaExe).then(s=>s.isFile()),true)
        assert.equal(await fs.stat(path.join(dir,'.minecraft')).then(()=>true).catch(()=>false),false)
        const plan = direct.buildLaunchPlan(prepared,{uuid:'a'.repeat(32),name:'Fixture',accessToken:'not-a-real-account-test-only',expiresAt:Date.now()+60000},config)
        assert.ok(plan.jvm.includes('-Xmx'+prepared.settings.ram+'M'))
        assert.ok(plan.game.includes(config.server.address))
        assert.ok(!plan.jvm.join(' ').includes('not-a-real-account-test-only'))
        assert.equal(plan.mainClass,'cpw.mods.bootstraplauncher.BootstrapLauncher')
        // Check real repair without launching: damage only isolated test files.
        const assetIndex=JSON.parse(await fs.readFile(path.join(prepared.assets,'indexes',prepared.vanilla.assetIndex.id+'.json'),'utf8'))
        const asset=Object.values(assetIndex.objects).find(item=>item.size>0&&item.size<100000)
        assert.ok(asset)
        const assetPath=path.join(prepared.assets,'objects',asset.hash.slice(0,2),asset.hash)
        const original=await fs.readFile(assetPath)
        await fs.writeFile(assetPath,Buffer.alloc(original.length))
        const other=path.join(prepared.dirs.mods,'unrelated-fixture.jar')
        await fs.writeFile(other,'preserve')
        await fs.writeFile(path.join(prepared.dirs.mods,config.autoModpack.fileName),'corrupt')
        const repaired=await direct.prepareIndependent(dir,config,()=>{}, {checkClosed:async()=>{},repair:true})
        assert.ok(repaired.repaired.repaired>=1)
        assert.deepEqual(await fs.readFile(assetPath),original)
        assert.equal(await autoModpack.status(prepared.dirs.mods,config.autoModpack),'ready')
        assert.equal(await fs.readFile(other,'utf8'),'preserve')
        console.log('Real repair passed: corrupted asset and AutoModpack fixed; unrelated mods preserved.')
        console.log('Direct preparation complete, real runtime and manifests verified. No game started or login used.')
    } finally {await fs.rm(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error.message);process.exitCode=1})
