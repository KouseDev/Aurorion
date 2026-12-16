const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const net=require('node:net')
const status=require('../app/assets/js/serverstatus')
const {extractJava}=require('../app/assets/js/managedJava')
const AdmZip=require('adm-zip')
const {render}=require('../scripts/render-view.cjs')
const config=require('../app/aurorion-config.json')
const pkg=require('../package.json')

function packet(value) {
    const body=Buffer.from(JSON.stringify(value))
    const payload=Buffer.concat([Buffer.from([0]),status.varint(body.length),body])
    return Buffer.concat([status.varint(payload.length),payload])
}
test('status protocol validates bounds and reports exact player count',()=>{
    const reply=packet({players:{online:17,max:80}})
    assert.equal(status.parseStatus(reply.subarray(0,3)),null)
    assert.deepEqual(status.parseStatus(reply),{online:17,max:80})
    assert.throws(()=>status.parseStatus(status.varint(status.MAX_PACKET+1)),/size/)
    assert.throws(()=>status.parseStatus(packet({players:{online:-1,max:80}})),/count/)
    assert.throws(()=>status.parseStatus(Buffer.from([255,255,255,255,255])),/VarInt/)
    assert.throws(()=>status.handshake('localhost',65536),/server/)
})
test('modern status query handles a split TCP response without login',async()=>{
    const response=packet({players:{online:9,max:80}})
    const server=net.createServer(client=>{
        client.once('data',request=>{
            assert.equal(request.at(-1),0)
            client.write(response.subarray(0,2))
            setTimeout(()=>client.end(response.subarray(2)),10)
        })
    })
    try{
        await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
        assert.deepEqual(await status.getStatus('127.0.0.1',server.address().port,1000),{online:9,max:80})
    }finally{await new Promise(resolve=>server.close(resolve))}
})
test('static view keeps exact portal, CSP, modern controls and no inactive scripts',async()=>{
    const html=await render()
    assert.match(html,/default-src 'none'; script-src 'self'/)
    assert.match(html,/connect-src 'none'/)
    assert.match(html,/aurorionOpenAppearance/)
    assert.match(html,/assets\/css\/official.css/)
    assert.match(await fs.readFile(path.join(__dirname,"../app/assets/css/official.css"),"utf8"),/aurorion-cover.webp/)
    assert.match(html,/officialStartup\.js/)
    assert.doesNotMatch(html,/uicore\.js|uibinder\.js|scripts\/landing\.js|<div id="loadingContainer"/)
    assert.equal(config.directLaunchEnabled,false)
    assert.deepEqual(Object.keys(pkg.dependencies),['adm-zip'])
})
test('Java extraction preserves valid files and rejects reserved windows paths',async()=>{
    const temp=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-zip-'))
    try{
        const build=async(name,file)=>{const zip=new AdmZip();zip.addFile(name,Buffer.from('fixture'));const target=path.join(temp,file);zip.writeZip(target);return target}
        const safe=await build('jdk-21.0.1/bin/java.exe','valid.zip')
        const root=await extractJava(safe,path.join(temp,'safe'))
        assert.equal(await fs.readFile(path.join(root,'bin','java.exe'),'utf8'),'fixture')
        const bad=await build('jdk-21.0.1/bin/CON.exe','bad.zip')
        await assert.rejects(extractJava(bad,path.join(temp,'bad')),/Caminho inseguro/)
    }finally{await fs.rm(temp,{recursive:true,force:true})}
})
test('installer artwork is a 24-bit BMP in the exact NSIS sizes',async()=>{
    for(const [name,width,height] of [['installerSidebar.bmp',164,314],['installerHeader.bmp',150,57]]){
        const bytes=await fs.readFile(path.join(__dirname,'../build',name))
        assert.equal(bytes.subarray(0,2).toString(),'BM')
        assert.equal(bytes.readInt32LE(18),width)
        assert.equal(bytes.readInt32LE(22),height)
        assert.equal(bytes.readUInt16LE(28),24)
    }
})
