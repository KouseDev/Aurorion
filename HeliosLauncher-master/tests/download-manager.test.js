const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const crypto=require('node:crypto')
const {transferFile,meter,verified}=require('../app/assets/js/downloadManager')
const direct=require('../app/assets/js/directGame')
const bytes=Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz')
const spec={url:'https://resources.download.minecraft.net/test',size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}
const allowed=url=>url.origin==='https://resources.download.minecraft.net'
async function fixture(t){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aurorion-download-'))
    t.after(()=>fs.rm(dir,{recursive:true,force:true}))
    return dir
}
test('resume retains only incomplete data and uses HTTP range with full digest verification',async t=>{
    const file=path.join(await fixture(t),'asset')
    await assert.rejects(transferFile(file,spec,{allowed,retries:0,fetchFile:async()=>new Response(bytes.subarray(0,12))}),/incompleto/)
    assert.equal(await fs.stat(file+'.aurorion-'+spec.sha256+'.part').then(s=>s.size),12)
    await assert.rejects(fs.stat(file),{code:'ENOENT'})
    const reports=[]
    await transferFile(file,spec,{allowed,retries:0,report:(...args)=>reports.push(args),fetchFile:async(url,options)=>{
        assert.equal(options.headers.Range,'bytes=12-')
        return new Response(bytes.subarray(12),{status:206,headers:{'Content-Range':'bytes 12-'+(bytes.length-1)+'/'+bytes.length}})
    }})
    assert.equal(await verified(file,spec),true)
    assert.equal(reports.at(-1)[0],bytes.length)
    assert.equal(await fs.readdir(path.dirname(file)).then(f=>f.length),1)
})
test('falls back to full response when server ignores byte range',async t=>{
    const file=path.join(await fixture(t),'asset')
    await fs.writeFile(file+'.aurorion-'+spec.sha256+'.part',bytes.subarray(0,4))
    await transferFile(file,spec,{allowed,retries:0,fetchFile:async(url,options)=>{
        assert.equal(options.headers.Range,'bytes=4-')
        return new Response(bytes)
    }})
    assert.deepEqual(await fs.readFile(file),bytes)
})
test('invalid range and corrupt resumed data never replace the final file',async t=>{
    const file=path.join(await fixture(t),'asset')
    await fs.writeFile(file,'previous')
    const partial=file+'.aurorion-'+spec.sha256+'.part'
    await fs.writeFile(partial,bytes.subarray(0,5))
    await assert.rejects(transferFile(file,spec,{allowed,retries:0,fetchFile:async()=>new Response(bytes.subarray(5),{status:206,headers:{'Content-Range':'bytes 4-35/36'}})}),/faixa/)
    assert.equal(await fs.readFile(file,'utf8'),'previous')
    await fs.writeFile(partial,Buffer.alloc(5))
    await assert.rejects(transferFile(file,spec,{allowed,retries:0,fetchFile:async()=>new Response(bytes.subarray(5),{status:206,headers:{'Content-Range':'bytes 5-'+(bytes.length-1)+'/'+bytes.length}})}),/integridade/)
    assert.equal(await fs.readFile(file,'utf8'),'previous')
    await assert.rejects(fs.stat(partial),{code:'ENOENT'})
})
test('reports real transfer speed and ETA, not cached bytes; clamps progress',()=>{
    let now=0;const values=[]
    const update=meter(1000,s=>values.push(s),()=>now)
    update('a',200,0,true)
    now=1000;update('a',400,200,true)
    assert.equal(values.at(-1).received,400)
    assert.equal(values.at(-1).speed,200)
    assert.equal(values.at(-1).eta,3)
    now=1500;update('a',1000,600,true)
    assert.equal(values.at(-1).percent,100)
})
test('batch repair leaves validated files untouched and downloads only damaged/missing ones',async t=>{
    const root=await fixture(t)
    const files=['first','second','third'].map(name=>path.join(root,name))
    const sha1=crypto.createHash('sha1').update(bytes).digest('hex')
    const descriptor={size:bytes.length,sha1,url:spec.url}
    await fs.writeFile(files[0],bytes)
    await fs.writeFile(files[1],Buffer.alloc(bytes.length))
    let calls=0
    const events=[]
    const res=await direct.downloadBatch(files.map(f=>[f,descriptor]),async()=>{calls++;return new Response(bytes)},(...args)=>events.push(args),2)
    assert.deepEqual(res,{checked:3,repaired:2})
    assert.equal(calls,2)
    assert.equal(events.at(-1)[0],100)
    assert.equal(events.at(-1)[1].total,bytes.length*2)
    for(const file of files)assert.deepEqual(await fs.readFile(file),bytes)
})
test('generated NeoForge outputs are compared with a trusted baseline; damaged one is quarantined',async t=>{
    const root=await fixture(t)
    const files=direct.generatedPaths(root)
    for(const file of files){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes)}
    await direct.saveGeneratedHashes(root,files)
    await fs.writeFile(files[1],Buffer.alloc(bytes.length))
    assert.equal(await direct.quarantineDamagedLoader(root,path.join(root,'missing.json'),'21.1.250',files),true)
    assert.ok(await fs.stat(files[0]).then(s=>s.isFile()))
    await assert.rejects(fs.stat(files[1]),{code:'ENOENT'})
    assert.equal((await fs.readdir(path.join(root,'repair-backups'))).length,1)
})
