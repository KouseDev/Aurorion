// Build a real MSIX with the Windows SDK. Preview identity is NOT a Store identity.
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { spawnSync } = require('node:child_process')
const AdmZip = require('adm-zip')
const root = path.resolve(__dirname, '..')
const preview = Object.freeze({ name: 'AurorionLauncher.Development', publisher: 'CN=AurorionLauncherDevelopment', publisherDisplayName: 'Aurorion Launcher contributors', displayName: 'Aurorion Launcher' })
const executable = 'Aurorion Launcher.exe'
const logos = {'StoreLogo.png':50,'Square44x44Logo.png':44,'Square150x150Logo.png':150}
const xml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c])
function packageVersion(version) {
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw Error('Use uma versão estável X.Y.Z.')
    const parts = version.split('.').map(Number)
    // Store major cannot be zero. Map X.Y.Z -> (X+1).Y.Z.0 monotonically.
    parts[0] += 1
    if (parts.some(n=>n>65535)) throw Error('Versão MSIX fora do limite.')
    return parts.join('.') + '.0' // The Store reserves the fourth component.
}
function identity(store,env=process.env) {
    if (!store) return {...preview}
    const result = {
        name: env.AURORION_STORE_IDENTITY_NAME,
        publisher: env.AURORION_STORE_PUBLISHER,
        publisherDisplayName: env.AURORION_STORE_PUBLISHER_DISPLAY_NAME,
        displayName: env.AURORION_STORE_APP_NAME
    }
    for (const [k,v] of Object.entries(result)) {
        if (typeof v !== 'string' || !v.trim() || v!==v.trim() || v.length>256 || /[\x00-\x1f\x7f]/.test(v)) throw Error('Identidade da Store ausente ou inválida: '+k)
    }
    if (!/^[A-Za-z0-9.-]{3,50}$/.test(result.name) || result.name.toLowerCase()===preview.name.toLowerCase()) throw Error('Informe Package/Identity/Name do Partner Center.')
    if (!/^CN=.+$/i.test(result.publisher) || result.publisher.toLowerCase()===preview.publisher.toLowerCase() || /OID\.2\.25\.311729368913984317654407730594956997722/i.test(result.publisher)) throw Error('Informe Package/Identity/Publisher do Partner Center, sem identidade de teste.')
    return result
}
function manifest(info,version) {
    const {name,publisher,publisherDisplayName,displayName}=info
    return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:uap10="http://schemas.microsoft.com/appx/manifest/uap/windows10/10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap uap10 rescap">
  <Identity Name="${xml(name)}" Publisher="${xml(publisher)}" Version="${packageVersion(version)}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>${xml(displayName)}</DisplayName>
    <PublisherDisplayName>${xml(publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
    <Description>Launcher comunitário para o servidor Aurorion.</Description>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources><Resource Language="pt-BR" /></Resources>
  <Applications>
    <Application Id="Aurorion" Executable="${executable}" uap10:RuntimeBehavior="win32App" uap10:TrustLevel="mediumIL">
      <uap:VisualElements DisplayName="${xml(displayName)}" Description="Launcher comunitário para o servidor Aurorion." BackgroundColor="#12101a" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`
}
async function sdkTool(name) {
    const base=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Windows Kits','10','bin')
    const dirs=(await fs.readdir(base,{withFileTypes:true})).filter(e=>e.isDirectory()&&/^10\.0\.\d+\.\d+$/.test(e.name))
    dirs.sort((a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true}))
    for(const dir of dirs){
        const tool=path.join(base,dir.name,'x64',name+'.exe')
        try{await fs.access(tool);return tool}catch{}
    }
    throw Error('Windows SDK x64 não encontrado: '+name)
}
function run(command,args) {
    const result=spawnSync(command,args,{stdio:'inherit',windowsHide:true})
    if(result.error)throw result.error
    if(result.status!==0)throw Error(path.basename(command)+' falhou: '+result.status)
}
function validatePackage(file,expected) {
    const zip=new AdmZip(file)
    // App packages use OPC part URIs (MakeAppx encodes spaces as %20).
    const names=new Set(zip.getEntries().map(e=>decodeURIComponent(e.entryName).replace(/\\/g,'/')))
    for(const name of ['AppxManifest.xml','AppxBlockMap.xml','[Content_Types].xml',executable,'resources/app.asar',...Object.keys(logos).map(n=>'Assets/'+n)]){
        if(!names.has(name))throw Error('Arquivo ausente no pacote: '+name+'; arquivos na raiz: '+[...names].filter(n=>!n.includes('/')).join(', '))
    }
    const actual=zip.readAsText('AppxManifest.xml').replace(/^\uFEFF/,'')
    if(actual.trim()!==expected.trim())throw Error('Manifesto resultante não corresponde ao solicitado.')
    if(names.has('AppxSignature.p7x'))throw Error('O pacote de envio deve ser independente de certificados de teste.')
}
async function packageMsix({store=false}={}) {
    if(process.platform!=='win32')throw Error('Compile o MSIX em Windows x64 com Windows SDK.')
    const info=identity(store),version=require('../package.json').version
    const source=path.join(root,'dist','win-unpacked')
    await fs.access(path.join(source,executable))
    await fs.access(path.join(source,'resources','app.asar'))
    const output=path.join(root,'dist','store')
    await fs.mkdir(output,{recursive:true})
    const dest=path.join(output,`Aurorion-Launcher-${store?'store':'msix-development'}-${version}-x64.msix`)
    const stage=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-msix-'))
    try{
        await fs.cp(source,stage,{recursive:true})
        const assets=path.join(stage,'Assets')
        await fs.mkdir(assets)
        run('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'msix-assets.ps1'),'-Source',path.join(root,'build','icon.png'),'-Destination',assets])
        const expected=manifest(info,version)
        await fs.writeFile(path.join(stage,'AppxManifest.xml'),expected,'utf8')
        run(await sdkTool('makeappx'),['pack','/d',stage,'/p',dest,'/o'])
        validatePackage(dest,expected)
        console.log('MSIX '+(store?'para avaliação no Partner Center':'de desenvolvimento (não enviar à Store)')+': '+dest)
        return dest
    }finally{await fs.rm(stage,{recursive:true,force:true})}
}
if(require.main===module){
    const args=process.argv.slice(2)
    if(args.some(a=>a!=='--store')||args.length>1){console.error('Uso: node scripts/package-msix.cjs [--store]');process.exitCode=1}
    else packageMsix({store:args.includes('--store')}).catch(error=>{console.error(error.message);process.exitCode=1})
}
module.exports={identity,manifest,packageVersion,validatePackage,preview,logos,sdkTool}
