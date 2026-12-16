// Header-only inspection before decoding local images. No dependency or network.
;(function() {
    const MAX_SOURCE_BYTES = 12 * 1024 * 1024
    const MAX_PIXELS = 16 * 1024 * 1024
    const MAX_WIDTH = 1920, MAX_HEIGHT = 1080
    function inspect(input) {
        const b = input instanceof Uint8Array ? input : new Uint8Array(input)
        const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
        const at = (offset, word) => offset >= 0 && offset + word.length <= b.length && [...word].every((c,i)=>b[offset+i]===c.charCodeAt(0))
        const result = (format, width, height) => {
            if (!width || !height || width * height > MAX_PIXELS || width > 8192 || height > 8192) throw new Error('Imagem muito grande. Use até 16 megapixels.')
            return {format,width,height}
        }
        if (b.length > MAX_SOURCE_BYTES) throw new Error('Escolha uma imagem de até 12 MB.')
        if (b.length >= 33 && b[0]===137 && at(1,'PNG') && b[4]===13 && b[5]===10 && b[6]===26 && b[7]===10 && at(12,'IHDR') && v.getUint32(8)===13) {
            // APNG is not accepted. Walk through complete chunks.
            let ended=false
            for(let p=8;p+12<=b.length;){
                const size=v.getUint32(p)
                if(p+12+size>b.length) throw new Error('Imagem PNG inválida.')
                if(at(p+4,'acTL')) throw new Error('Escolha uma imagem estática.')
                if(at(p+4,'IEND')){ended=true;break}
                p+=12+size
            }
            if(!ended)throw new Error('Imagem PNG incompleta.')
            return result('png',v.getUint32(16),v.getUint32(20))
        }
        if (b.length>=4 && b[0]===255 && b[1]===216) {
            let p=2
            while(p+3<b.length){
                if(b[p++]!==255)break
                while(p<b.length&&b[p]===255)p++
                const marker=b[p++]
                if(marker===0xda||marker===0xd9)break
                if(marker===1||(marker>=0xd0&&marker<=0xd7))continue
                if(p+2>b.length)break
                const length=v.getUint16(p)
                if(length<2||p+length>b.length)break
                if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=8)
                    return result('jpeg',v.getUint16(p+5),v.getUint16(p+3))
                p+=length
            }
            throw new Error('Imagem JPEG inválida.')
        }
        if (b.length>=20 && at(0,'RIFF') && at(8,'WEBP') && v.getUint32(4,true)+8===b.length) {
            const u24=p=>b[p]+b[p+1]*256+b[p+2]*65536
            let dimensions
            for(let p=12;p+8<=b.length;){
                const size=v.getUint32(p+4,true), start=p+8
                if(start+size>b.length)throw new Error('Imagem WebP inválida.')
                if(at(p,'ANIM')||at(p,'ANMF'))throw new Error('Escolha uma imagem estática.')
                if(at(p,'VP8X')&&size===10){
                    if(b[start]&2)throw new Error('Escolha uma imagem estática.')
                    dimensions=result('webp',1+u24(start+4),1+u24(start+7))
                }
                if(!dimensions&&at(p,'VP8 ')&&size>=10&&b[start+3]===157&&b[start+4]===1&&b[start+5]===42)
                    dimensions=result('webp',v.getUint16(start+6,true)&0x3fff,v.getUint16(start+8,true)&0x3fff)
                if(!dimensions&&at(p,'VP8L')&&size>=5&&b[start]===47){
                    const bits=v.getUint32(start+1,true)
                    dimensions=result('webp',1+(bits&0x3fff),1+((bits>>>14)&0x3fff))
                }
                p=start+size+(size%2)
            }
            if(dimensions)return dimensions
        }
        throw new Error('Formato inválido. Escolha JPG, PNG ou WebP estático.')
    }
    function fit(width,height){
        const scale=Math.min(1,MAX_WIDTH/width,MAX_HEIGHT/height)
        return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
    }
    const api={inspect,fit,MAX_SOURCE_BYTES,MAX_PIXELS,MAX_WIDTH,MAX_HEIGHT}
    if(typeof module==='object'&&module.exports)module.exports=api
    else window.aurorionImageInfo=api
})()
