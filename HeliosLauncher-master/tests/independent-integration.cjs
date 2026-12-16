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
        console.log('Direct preparation complete, real runtime and manifests verified. No game started or login used.')
    } finally {await fs.rm(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error.message);process.exitCode=1})
