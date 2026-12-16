// Real network integration on a Windows CI computer. All installation data is
// synthetic and temporary; do not open the official launcher or access accounts.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const run = promisify(execFile)
const config = require('../app/aurorion-config.json')
const { prepareGame, ensureNeoForge } = require('../app/assets/js/prepareGame')
const { getDirectories, detectNeoForge } = require('../app/assets/js/officiallauncher')
const autoModpack = require('../app/assets/js/automodpack')
const { addServer } = require('../app/assets/js/serverlist')
;(async () => {
    const appData = await fs.mkdtemp(path.join(os.tmpdir(), 'aurorion-network-test-'))
    try {
        const dirs = getDirectories(appData)
        await fs.mkdir(dirs.minecraft, { recursive:true })
        const file = path.join(dirs.minecraft, 'launcher_profiles.json')
        await fs.writeFile(file, JSON.stringify({ profiles:{ original:{name:'Original',type:'custom',lastVersionId:'1.21.1'} }, version:3 }))
        const options = {
            checkClosed:async () => {},
            ensureNeoForge: (d, server, spec, javaExe, report) => ensureNeoForge(d,server,spec,javaExe,report,{
                run: async (...args) => {
                    try {
                        const result = await run(...args)
                        console.log(result.stdout.slice(-3000))
                        return result
                    } catch (error) {
                        console.error('NeoForge installer failure:', (error.stdout || '').slice(-8000), (error.stderr || '').slice(-8000))
                        throw error
                    }
                }
            })
        }
        let last = ''
        const result = await prepareGame(appData, config, ({stage,message,percent}) => {
            const label = stage + ' ' + message
            if (label !== last || percent === 100 || (percent !== null && percent % 25 === 0)) console.log(label, percent ?? '')
            last = label
        }, options)
        assert.equal(result.ok,true,result.message)
        const data = JSON.parse(await fs.readFile(file,'utf8'))
        assert.equal(data.profiles.original.name,'Original')
        const profile = data.profiles[data.selectedProfile]
        assert.equal(profile.name,'Aurorion')
        assert.equal(profile.lastVersionId,'neoforge-21.1.250')
        assert.equal(profile.gameDir,dirs.game)
        assert.ok((await fs.stat(profile.javaDir)).isFile())
        assert.equal(await detectNeoForge(dirs.minecraft, config.server),true)
        assert.equal(await autoModpack.status(dirs.mods,config.autoModpack),'ready')
        assert.equal(addServer(await fs.readFile(path.join(dirs.game,'servers.dat')),config.server).changed,false)
        const second = await prepareGame(appData, config, () => {}, options)
        assert.equal(second.ok,true,second.message)
        const secondData = JSON.parse(await fs.readFile(file,'utf8'))
        assert.equal(secondData.selectedProfile,data.selectedProfile)
        assert.equal(Object.values(secondData.profiles).filter(p => p.name === 'Aurorion').length,1)
        console.log('Real Windows preparation passed: Java, Minecraft, NeoForge, AutoModpack, profile and server list.')
    } finally {
        await fs.rm(appData,{recursive:true,force:true})
    }
})().catch(error => { console.error(error); process.exitCode=1 })
