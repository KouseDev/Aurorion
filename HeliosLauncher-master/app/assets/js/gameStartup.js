// Bounded startup observation. Never store Java arguments, account data or raw
// Minecraft output; the game owns its local latest.log and crash-reports.
const fs=require('node:fs/promises')
const path=require('node:path')

const MAX_TAIL=128*1024
const MAX_WAIT=60000
const SIGNAL=/^[A-Z0-9_]{1,32}$/
async function snapshot(file){
    try{
        const info=await fs.lstat(file)
        return info.isFile()?{size:info.size,mtime:info.mtimeMs,ctime:info.ctimeMs,ino:info.ino}:null
    }catch{return null}
}
function unchanged(a,b){
    return !!a&&!!b&&a.size===b.size&&a.mtime===b.mtime&&a.ctime===b.ctime&&a.ino===b.ino
}
const latest=game=>path.join(game,'logs','latest.log')
async function tail(file,info,minimum=0,includeHead=false){
    if(!info||info.size<=minimum)return ''
    let fd
    try{
        fd=await fs.open(file,'r')
        const actual=await fd.stat()
        if(!actual.isFile()||actual.ino!==info.ino||actual.size<minimum)return ''
        const size=Math.min(MAX_TAIL,actual.size-minimum)
        const buffer=Buffer.alloc(size)
        const {bytesRead}=await fd.read(buffer,0,size,actual.size-size)
        const end=buffer.subarray(0,bytesRead).toString('utf8')
        if(!includeHead||actual.size<=MAX_TAIL)return end
        const head=Buffer.alloc(Math.min(32*1024,actual.size-size))
        const first=await fd.read(head,0,head.length,0)
        return head.subarray(0,first.bytesRead).toString('utf8')+'\n'+end
    }catch{return ''}finally{if(fd)await fd.close().catch(()=>{})}
}
async function newLog(game,previous,started){
    const file=latest(game),info=await snapshot(file)
    if(!info||unchanged(previous,info)||info.mtime<started-2000)return ''
    // If the game appended instead of rotating its log, ignore the old prefix.
    const minimum=previous&&previous.ino===info.ino&&info.size>=previous.size?previous.size:0
    return tail(file,info,minimum)
}
async function recentReport(game,started){
    const candidates=[]
    for(const [dir,pattern] of [[path.join(game,'crash-reports'),/^crash-.*\.txt$/i],[game,/^hs_err_pid\d+\.log$/i]]){
        try{
            for(const name of await fs.readdir(dir)){
                if(!pattern.test(name))continue
                const file=path.join(dir,name),info=await snapshot(file)
                if(info&&info.mtime>=started-2000)candidates.push({file,info})
            }
        }catch{}
    }
    const report=candidates.sort((a,b)=>b.info.mtime-a.info.mtime)[0]
    return report?tail(report.file,report.info,0,true):''
}
function classify(text){
    if(/Could not reserve enough space|Native memory allocation.*failed|There is insufficient memory for the Java Runtime Environment|os::commit_memory.*failed/i.test(text))return 'native-memory'
    if(/OutOfMemoryError|Java heap space|GC overhead limit exceeded/i.test(text))return 'heap'
    if(/GLFW error|Failed to create (?:GLFW )?window|OpenGL.*(?:not supported|error|failed)|EXCEPTION_ACCESS_VIOLATION.*(?:nvoglv|atio|ig[cd])/is.test(text))return 'graphics'
    if(/MixinApplyError|MixinTransformerError|InvalidMixinException|InjectionError|Critical injection failure/i.test(text))return 'mixin'
    if(/ModLoadingException|Missing or unsupported mandatory dependencies|requires (?:version|minecraft|neoforge)|Incompatible mod set/i.test(text))return 'mods'
    if(/ZipException|invalid LOC header|invalid CEN header|invalid or corrupt jarfile|ClassNotFoundException|NoClassDefFoundError/i.test(text))return 'files'
    if(/EXCEPTION_ACCESS_VIOLATION|A fatal error has been detected by the Java Runtime Environment/i.test(text))return 'native'
    return text?'unknown':'no-log'
}
const hints={
    'native-memory':'O Java não conseguiu reservar memória. Feche outros programas e confira a RAM nas Configurações.',
    heap:'O Minecraft ficou sem memória Java. Confira a RAM nas Configurações sem comprometer a memória do Windows.',
    graphics:'O log indica um problema de vídeo/OpenGL. Confira o driver da placa de vídeo.',
    mixin:'O log indica falha de integração de mods (Mixin). Confira o modpack do servidor.',
    mods:'O log indica dependências ou versões incompatíveis de mods. Confira o AutoModpack.',
    files:'O log indica possível problema de arquivos ou bibliotecas. Use Verificar e reparar nas Configurações.',
    native:'O Java registrou uma falha nativa. Consulte o relatório de erro na pasta do jogo.',
    unknown:'Consulte os logs e crash-reports na pasta do jogo.',
    'no-log':'Nenhum log novo foi encontrado. Confira memória, Java e os relatórios de erro na pasta do jogo.'
}
async function describeExit(game,previous,started,code,signal){
    const output=await newLog(game,previous,started)
    const report=await recentReport(game,started)
    const cause=classify([output,report].filter(Boolean).join('\n'))
    const exit=Number.isInteger(code)?String(code):SIGNAL.test(signal||'')?signal:'desconhecido'
    return {cause,exit,message:'Minecraft encerrou durante a inicialização (código '+exit+'). '+hints[cause]}
}
function readyMarker(text){
    // Quick Play only attempts its connection after the client has loaded the
    // initial resources. A connection attempt is not proof of successful login.
    return /\[Render thread\/INFO\][^\r\n]*\bConnecting to\b/i.test(text)
}
function observe(child,readLog,{maxMs=MAX_WAIT,pollMs=1500,settleMs=8000}={}){
    return new Promise(resolve=>{
        let timer,deadline,readyAt=0,done=false
        const finish=result=>{
            if(done)return
            done=true
            clearTimeout(timer);clearTimeout(deadline)
            child.removeListener('exit',onExit)
            resolve(result)
        }
        const onExit=(code,signal)=>finish({exited:true,code,signal})
        child.once('exit',onExit)
        if((child.exitCode!==null&&child.exitCode!==undefined)||child.signalCode)return onExit(child.exitCode,child.signalCode)
        const check=async()=>{
            if(done)return
            try{if(!readyAt&&readyMarker(await readLog()))readyAt=Date.now()}catch{}
            if(done)return
            if(readyAt&&Date.now()-readyAt>=settleMs)return finish({exited:false,ready:true})
            timer=setTimeout(check,pollMs)
        }
        deadline=setTimeout(()=>finish({exited:false,ready:false}),maxMs)
        void check()
    })
}
module.exports={snapshot,latest,newLog,describeExit,classify,readyMarker,observe,MAX_WAIT}
