// Read-only, bounded, on-demand disk usage. Do not follow symlinks/junctions.
const fs=require('node:fs/promises')
const path=require('node:path')
const MAX_ENTRIES=180000
const MAX_MS=12000
async function inspectStorage(appData,{maxEntries=MAX_ENTRIES,maxMs=MAX_MS}={}){
    const root=path.join(appData,'Aurorion')
    const sections=[
        ['minecraft','Minecraft e bibliotecas',['minecraft']],
        ['java','Java e downloads',['runtime']],
        ['mods','Mods da pasta mods',['game','mods']],
        ['game','Jogo e outros dados',['game'],new Set(['mods'])],
        ['appearance','Fundos e aparência',['appearance']]
    ]
    const deadline=Date.now()+maxMs
    let remaining=maxEntries
    async function normalDirectory(dir){
        try{const info=await fs.lstat(dir);return info.isDirectory()&&!info.isSymbolicLink()}
        catch(error){if(error.code==='ENOENT')return false;throw error}
    }
    let rootValid
    try{rootValid=await normalDirectory(root)}catch{rootValid=false}
    const result=[]
    for(const [id,label,parts,exclude] of sections){
        let bytes=0, files=0,partial=false,dir=root
        try{
            let exists=rootValid
            for(const part of parts){dir=path.join(dir,part);if(exists)exists=await normalDirectory(dir)}
            async function walk(folder,depth=0){
                if(depth>64||remaining<=0||Date.now()>=deadline){partial=true;return}
                try{
                    for await(const entry of await fs.opendir(folder)){
                        if(remaining--<=0||Date.now()>=deadline){partial=true;return}
                        if(depth===0&&exclude?.has(entry.name))continue
                        if(entry.isSymbolicLink())continue
                        try{
                            const next=path.join(folder,entry.name),info=await fs.lstat(next)
                            if(info.isSymbolicLink())continue
                            if(info.isDirectory())await walk(next,depth+1)
                            else if(info.isFile()){bytes+=info.size;files++}
                            if(remaining<=0||Date.now()>=deadline){partial=true;return}
                        }catch{partial=true}
                    }
                }catch{partial=true}
            }
            if(exists)await walk(dir)
        }catch{partial=true}
        result.push({id,label,bytes,files,partial})
    }
    return {sections:result,total:result.reduce((sum,item)=>sum+item.bytes,0),partial:result.some(item=>item.partial)}
}
module.exports={inspectStorage,MAX_ENTRIES,MAX_MS}
