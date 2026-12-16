// Render the inactive legacy template branches out of the distributed application.
// Only project-owned templates and language files are read at build time.
const fs=require('node:fs/promises')
const path=require('node:path')
const ejs=require('ejs')
const toml=require('toml')

function merge(target,source) {
    for(const [key,value] of Object.entries(source)){
        if(['__proto__','prototype','constructor'].includes(key))throw new Error('Invalid language key')
        if(value && typeof value==='object' && !Array.isArray(value)){
            if(!Object.hasOwn(target,key))target[key]=Object.create(null)
            merge(target[key],value)
        }else target[key]=value
    }
    return target
}
async function render(root=path.resolve(__dirname,'..')){
    const config=JSON.parse(await fs.readFile(path.join(root,'app','aurorion-config.json'),'utf8'))
    if(config.launchMode!=='official')throw new Error('The packaged Aurorion application only supports the isolated launcher mode.')
    const messages=Object.create(null)
    for(const name of ['en_US','pt_BR','_custom']){
        merge(messages,toml.parse(await fs.readFile(path.join(root,'app','assets','lang',name+'.toml'),'utf8')))
    }
    const lang=(key,placeholders)=>{
        let result=messages.ejs
        for(const part of key.split('.')){
            if(!result||!Object.hasOwn(result,part))return ''
            result=result[part]
        }
        if(typeof result!=='string')return ''
        for(const [name,value] of Object.entries(placeholders||{})) result=result.replace('{'+name+'}',String(value))
        return result
    }
    const version=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version
    return ejs.renderFile(path.join(root,'app','official.ejs'),{aurorion:config,version})
}
if(require.main===module)render().then(html=>fs.writeFile(path.join(__dirname,'..','app','official.html'),html,'utf8')).catch(error=>{console.error(error);process.exitCode=1})
module.exports={render}
