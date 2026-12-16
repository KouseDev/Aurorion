// Modern Minecraft Java status query with no third-party dependency.
// Bound time, response size and player values. Never issue a login request.
const net=require('node:net')
const MAX_PACKET=1024*1024
function varint(value){
    if(!Number.isInteger(value)||value<0||value>0x7fffffff)throw new Error('Invalid VarInt')
    const bytes=[]
    do{const chunk=value&127;value>>>=7;bytes.push(chunk|(value?128:0))}while(value)
    return Buffer.from(bytes)
}
function readVarInt(bytes,offset=0){
    let result=0
    for(let i=0;i<5;i++){
        if(offset+i>=bytes.length)return null
        const byte=bytes[offset+i]
        if(i===4&&byte>7)throw new Error('Invalid VarInt')
        result+= (byte&127)*2**(7*i)
        if(!(byte&128))return {value:result,end:offset+i+1}
    }
    throw new Error('Invalid VarInt')
}
const framed=body=>Buffer.concat([varint(body.length),body])
function handshake(host,port,protocol=767){
    const name=Buffer.from(host,'utf8'),portBytes=Buffer.alloc(2)
    if(!name.length||name.length>255||!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid server')
    portBytes.writeUInt16BE(port)
    return Buffer.concat([framed(Buffer.concat([Buffer.from([0]),varint(protocol),varint(name.length),name,portBytes,Buffer.from([1])])),Buffer.from([1,0])])
}
function parseStatus(buffer){
    const frame=readVarInt(buffer)
    if(!frame)return null
    if(frame.value<2||frame.value>MAX_PACKET)throw new Error('Invalid status size')
    const end=frame.end+frame.value
    if(buffer.length<end)return null
    const body=buffer.subarray(frame.end,end)
    const type=readVarInt(body)
    if(!type||type.value!==0)throw new Error('Invalid status packet')
    const size=readVarInt(body,type.end)
    if(!size||size.value<2||size.end+size.value!==body.length)throw new Error('Invalid status payload')
    const {players}=JSON.parse(body.subarray(size.end).toString('utf8'))
    if(!Number.isSafeInteger(players?.online)||!Number.isSafeInteger(players?.max)||players.online<0||players.max<0||players.online>1e7||players.max>1e7)throw new Error('Invalid player count')
    return {online:players.online,max:players.max}
}
function getStatus(host,port=25565,timeout=4000){
    const request=handshake(host,port)
    return new Promise((resolve,reject)=>{
        const socket=net.createConnection({host,port})
        let prefix=Buffer.alloc(0),size=null,total=0,done=false
        const chunks=[]
        const timer=setTimeout(()=>settle(new Error('Status timed out')),timeout)
        function settle(error,status){
            if(done)return
            done=true;clearTimeout(timer);socket.destroy()
            if(error)reject(error);else resolve(status)
        }
        socket.once('connect',()=>socket.write(request))
        socket.on('data',chunk=>{
            total+=chunk.length
            if(total>MAX_PACKET+5||chunks.length>=16384)return settle(new Error('Status too large'))
            chunks.push(chunk)
            try{
                if(size===null){
                    prefix=Buffer.concat([prefix,chunk.subarray(0,5-prefix.length)])
                    const length=readVarInt(prefix)
                    if(!length)return
                    if(length.value<2||length.value>MAX_PACKET)throw new Error('Invalid status size')
                    size=length.end+length.value
                }
                if(total>=size)settle(null,parseStatus(Buffer.concat(chunks,total)))
            }catch(error){settle(error)}
        })
        socket.once('error',error=>settle(error))
        socket.once('end',()=>settle(new Error('Incomplete status')))
        socket.once('close',()=>settle(new Error('Connection closed')))
    })
}
module.exports={getStatus,handshake,varint,readVarInt,parseStatus,MAX_PACKET}
