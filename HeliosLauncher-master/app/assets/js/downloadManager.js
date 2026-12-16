// Verified, disk-streamed downloads. Only trusted sources supplied by the caller
// are accepted. Partial files have a digest-specific name and are never executed.
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { createReadStream } = require('node:fs')
const MAX_SIZE = 320 * 1024 ** 2
class DownloadError extends Error {
    constructor(message, retryable = false) { super(message); this.retryable = retryable }
}
const fail = (message, retryable) => new DownloadError(message, retryable)
function specInfo(spec) {
    const algorithm = spec.sha256 ? 'sha256' : 'sha1'
    const digest = spec[algorithm]
    const length = algorithm === 'sha256' ? 64 : 40
    if (typeof digest !== 'string' || !new RegExp('^[a-f0-9]{'+length+'}$','i').test(digest) ||
        !Number.isSafeInteger(spec.size) || spec.size < 0 || spec.size > MAX_SIZE) throw fail('Metadados de download inválidos.')
    return {algorithm,digest:digest.toLowerCase()}
}
async function hashFile(file, algorithm = 'sha256') {
    const hash = createHash(algorithm)
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    return hash.digest('hex')
}
async function verified(file,spec) {
    const {algorithm,digest} = specInfo(spec)
    try {
        const stat = await fs.lstat(file)
        return stat.isFile() && stat.size === spec.size && await hashFile(file,algorithm) === digest
    } catch (error) { if (error.code === 'ENOENT') return false; throw error }
}
// Progress measures bytes, not the number of differently-sized files.
// Rate uses only new network bytes; cached/resumed bytes are not network traffic.
function meter(total, callback, clock = Date.now) {
    let last = -Infinity, started = null, net = 0, received = 0
    const offsets = new Map()
    return (key, loaded, delta = 0, force = false) => {
        const now = clock()
        if (started === null) started = now
        received += loaded - (offsets.get(key) || 0)
        offsets.set(key, loaded)
        net += Math.max(0,delta)
        if (!force && now-last < 350) return
        last = now
        const seconds = (now-started)/1000
        const speed = seconds >= 0.5 && net > 0 ? Math.round(net/seconds) : 0
        callback({received:Math.max(0,Math.min(total,received)),total,
            speed,eta:speed > 0 ? Math.ceil(Math.max(0,total-received)/speed) : null,
            percent: total > 0 ? Math.floor(Math.max(0,Math.min(total,received))*100/total) : 100})
    }
}
function validateURL(url,allowed) {
    const candidate = new URL(url)
    if (candidate.protocol !== 'https:' || candidate.username || candidate.password || !allowed(candidate)) throw fail('Origem do download não permitida.')
    return candidate
}
async function request(url, offset, {fetchFile,allowed,timeout,redirects}) {
    let next = validateURL(url,allowed)
    const headers = {'Accept-Encoding':'identity'}
    if (offset) headers.Range = 'bytes='+offset+'-'
    const signal = AbortSignal.timeout(timeout)
    for (let i=0;i<5;i++) {
        let response
        try { response = await fetchFile(next.toString(),{headers,redirect:'manual',signal}) }
        catch { throw fail('Download interrompido. Tente novamente.',true) }
        if (![301,302,303,307,308].includes(response.status)) return response
        const target = response.headers.get('location')
        await response.body?.cancel()
        if (!redirects || !target) throw fail('Redirecionamento não permitido.')
        next = validateURL(new URL(target,next),allowed)
    }
    throw fail('Redirecionamentos em excesso.')
}
const pending = new Map()
async function transferFile(target,spec,options={}) {
    // Serialize identical targets in this process. The app itself is single-instance.
    if (pending.has(target)) {await pending.get(target);return transferFile(target,spec,options)}
    const task = transfer(target,spec,options)
    pending.set(target,task)
    try {return await task}
    finally {if(pending.get(target)===task) pending.delete(target)}
}
async function transfer(target,spec,{
    fetchFile=fetch,allowed=()=>false,report=()=>{},timeout=120000,redirects=false,retries=1,skipVerified=false
}={}) {
    const {algorithm,digest}=specInfo(spec)
    validateURL(spec.url,allowed)
    if (!skipVerified && await verified(target,spec)) {report(spec.size,0,true);return {downloaded:false}}
    await fs.mkdir(path.dirname(target),{recursive:true})
    const partial=target+'.aurorion-'+digest+'.part'
    const removePartial=()=>fs.rm(partial,{force:true})
    const stat=async()=>{try{return await fs.lstat(partial)}catch(e){if(e.code==='ENOENT')return null;throw e}}
    for(let attempt=0;;attempt++){
        let handle
        try {
            let info=await stat()
            if (info && (!info.isFile() || info.size>spec.size)) {await removePartial();info=null}
            let offset=info?.size||0
            if(info && !offset && spec.size>0){await removePartial();info=null}
            if(offset===spec.size && info){
                if(await verified(partial,spec)){
                    await fs.rename(partial,target);report(spec.size,0,true);return {downloaded:true}
                }
                await removePartial();offset=0
            }
            if(spec.size===0 && digest===createHash(algorithm).digest('hex')){
                await fs.writeFile(partial,Buffer.alloc(0),{flag:'wx'})
                await fs.rename(partial,target);report(0,0,true);return {downloaded:true}
            }
            report(offset,0,true)
            let response=await request(spec.url,offset,{fetchFile,allowed,timeout,redirects})
            if(offset && response.status===416){
                await response.body?.cancel();await removePartial();offset=0
                response=await request(spec.url,0,{fetchFile,allowed,timeout,redirects})
            }
            if(!response.ok || !response.body){
                await response.body?.cancel()
                throw fail('O download oficial está indisponível. Tente novamente.',[408,429,500,502,503,504].includes(response.status))
            }
            if(response.status===206){
                const range=response.headers.get('content-range')
                if(!offset || range!==('bytes '+offset+'-'+(spec.size-1)+'/'+spec.size)){
                    await response.body.cancel();await removePartial();throw fail('O servidor enviou uma faixa de download inválida.')
                }
            } else if(response.status===200){
                // Range unsupported: start this file again without damaging the final file.
                if(offset){await removePartial();offset=0;report(0,0,true)}
            } else {await response.body.cancel();throw fail('Resposta de download inesperada.')}
            let received=offset
            handle=await fs.open(partial,offset?'a':'wx')
            try{
                for await(const chunk of response.body){
                    if(received+chunk.length>spec.size) throw fail('O tamanho recebido não corresponde ao arquivo oficial.')
                    await handle.writeFile(chunk)
                    received+=chunk.length
                    report(received,chunk.length,false)
                }
            } catch(error){
                if(error instanceof DownloadError)throw error
                // Keep only bytes already written. Non-network I/O failures are not retried.
                if(error.code && /ENOSPC|EACCES|EPERM|EIO/.test(error.code))throw error
                throw fail('Download interrompido. Tente novamente.',true)
            }
            await handle.close();handle=null
            if(received!==spec.size)throw fail('Download incompleto. Tente novamente.',true)
            if(!await verified(partial,spec)){
                await removePartial()
                // A resumed prefix may have been damaged; allow a clean attempt once.
                throw fail('O arquivo não passou na verificação de integridade ('+algorithm.toUpperCase()+').',offset>0)
            }
            await fs.rename(partial,target)
            report(spec.size,0,true)
            return {downloaded:true}
        }catch(error){
            if(handle){await handle.close();handle=null}
            if(error instanceof DownloadError && /tamanho recebido/.test(error.message))await removePartial()
            if(!(error instanceof DownloadError) || !error.retryable || attempt>=retries)throw error
            // Retry only transient failures, with no indefinite loop.
            await new Promise(resolve=>setTimeout(resolve,Math.min(1000*(attempt+1),2000)))
        }
    }
}
module.exports={DownloadError,verified,hashFile,meter,transferFile}
