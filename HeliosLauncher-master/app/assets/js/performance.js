const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { randomUUID } = require('node:crypto')
const MiB = 1024 ** 2
const RESOLUTIONS = Object.freeze({'default':null,'854x480':[854,480],'1280x720':[1280,720],'1600x900':[1600,900],'1920x1080':[1920,1080],'2560x1440':[2560,1440]})
function resolution(settings){ const size=Object.hasOwn(RESOLUTIONS,settings.resolution)?RESOLUTIONS[settings.resolution]:null;return size?{width:size[0],height:size[1]}:null }

function limits(totalBytes = os.totalmem()) {
    const total = Math.floor(totalBytes / MiB)
    const max = Math.max(1024, Math.min(16384, Math.floor((total - Math.max(2048, total * .25)) / 512) * 512))
    const recommended=Math.min(max,total<10000?4096:total<20000?6144:8192)
    const presets={
        light:{ram:Math.min(max,total<6000?2048:total<10000?3072:4096),lowGraphics:true},
        balanced:{ram:recommended,lowGraphics:false},
        high:{ram:Math.min(max,total<10000?5120:total<20000?8192:12288),lowGraphics:false}
    }
    return {total,min:1024,max,recommended,presets}
}
function validate(input = {}, totalBytes) {
    if (!input || typeof input !== 'object') input = {}
    const range = limits(totalBytes)
    const preset=Object.hasOwn(range.presets,input.preset)?input.preset:'custom'
    const selected=range.presets[preset]
    const ram = selected?selected.ram:Number.isInteger(input.ram) ? Math.max(range.min, Math.min(range.max, Math.floor(input.ram / 512) * 512)) : range.recommended
    return { preset,ram,lowGraphics:selected?selected.lowGraphics:input.lowGraphics===true,closeAfterLaunch:input.closeAfterLaunch!==false, closeAfterOfficial:input.closeAfterOfficial===true,
        resolution:Object.hasOwn(RESOLUTIONS,input.resolution)?input.resolution:'default',
        displayMode:['default','windowed','fullscreen'].includes(input.displayMode)?input.displayMode:'default',
        downloadConcurrency:Number.isInteger(input.downloadConcurrency)&&input.downloadConcurrency>=1&&input.downloadConcurrency<=5?input.downloadConcurrency:'auto' }
}
function downloadConcurrency(settings,totalBytes=os.totalmem(),freeBytes=os.freemem()){
    const requested=settings?.downloadConcurrency
    if(Number.isInteger(requested)&&requested>=1&&requested<=5)return requested
    const total=limits(totalBytes).total,free=Math.floor(freeBytes/MiB)
    return free<1536?1:free<3072||total<6000?2:total<10000?3:5
}
const filePath = appData => path.join(appData, 'Aurorion', 'performance.json')
async function read(appData) {
    try { return validate(JSON.parse(await fs.readFile(filePath(appData), 'utf8'))) }
    catch { return validate({preset:'balanced'}) }
}
async function writeAtomic(file, contents) {
    await fs.mkdir(path.dirname(file), { recursive: true })
    const tmp = file + '.' + randomUUID() + '.tmp'
    try { await fs.writeFile(tmp, contents, { flag: 'wx' }); await fs.rename(tmp, file) }
    finally { await fs.rm(tmp, { force: true }) }
}
async function save(appData, input) {
    const settings = validate(input)
    await writeAtomic(filePath(appData), JSON.stringify(settings, null, 2) + '\n')
    return settings
}
function memoryArgs(settings) {
    return ['-Xms512M', '-Xmx' + settings.ram + 'M', '-XX:+UseG1GC']
}
// Only the isolated Aurorion options file is modified, and only when requested.
async function graphics(game, settings) {
    const presets={
        light:{renderDistance:'6',simulationDistance:'5',graphicsMode:'0',particles:'1',entityDistanceScaling:'0.75',maxFps:'60',clouds:'false'},
        balanced:{renderDistance:'8',simulationDistance:'6',graphicsMode:'0',particles:'1',entityDistanceScaling:'0.85',maxFps:'90',clouds:'false'},
        high:{renderDistance:'12',simulationDistance:'8',graphicsMode:'1',particles:'0',entityDistanceScaling:'1.0',maxFps:'120',clouds:'true'}
    }
    const edits={...(presets[settings.preset]||(settings.lowGraphics?presets.light:null))}
    if(settings.displayMode==='fullscreen'||settings.displayMode==='windowed')edits.fullscreen=String(settings.displayMode==='fullscreen')
    if(!Object.keys(edits).length)return
    const file = path.join(game, 'options.txt')
    const marker = path.join(game,'.aurorion-graphics.json')
    const fingerprint=JSON.stringify(edits)
    // Apply the selected preset once (or when the settings change). Subsequent
    // changes made inside Minecraft remain untouched; recreate missing options.
    try{
        if((await fs.lstat(file)).isFile()&&await fs.readFile(marker,'utf8')===fingerprint)return
    }catch{}
    let existing = ''
    try { existing = await fs.readFile(file, 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
    const lines = existing.split(/\r?\n/).filter(Boolean)
    for (const [key, value] of Object.entries(edits)) {
        const i = lines.findIndex(line => line.startsWith(key + ':'))
        if (i < 0) lines.push(key + ':' + value)
        else lines[i] = key + ':' + value
    }
    const next=lines.join('\n')+'\n'
    if(next===existing){await writeAtomic(marker,fingerprint);return}
    if (existing) {
        try { await fs.writeFile(file + '.aurorion-backup', existing, { flag: 'wx' }) }
        catch (error) { if (error.code !== 'EEXIST') throw error }
    }
    await writeAtomic(file,next)
    await writeAtomic(marker,fingerprint)
}
module.exports = { downloadConcurrency, resolution, RESOLUTIONS, limits, validate, read, save, graphics, memoryArgs, writeAtomic }
