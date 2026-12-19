// Microsoft personal account OAuth, system browser + loopback PKCE.
// No shared/borrowed client IDs, client secrets, passwords, or renderer tokens.
const http = require('node:http')
const { randomBytes, createHash, timingSafeEqual } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { writeAtomic } = require('./performance')
const { PreparationError } = require('./managedJava')
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const base = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/'
const scope = 'XboxLive.signin offline_access'
const fail = message => new PreparationError(message)
function enabled(config) { return config.directLaunchEnabled === true && uuid.test(config.microsoftClientId) }
function pkce() {
    const verifier = randomBytes(48).toString('base64url')
    return { verifier, challenge:createHash('sha256').update(verifier).digest('base64url'),state:randomBytes(32).toString('base64url') }
}
function stateMatches(expected,actual) {
    return typeof actual === 'string' && actual.length === expected.length && Buffer.byteLength(actual) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(actual),Buffer.from(expected))
}
async function request(url, options, message, fetchFile = fetch) {
    let response
    try { response = await fetchFile(url,{...options,redirect:'error',signal:AbortSignal.timeout(30000)}) }
    catch { throw fail('Falha de conexão durante a autenticação. Tente novamente.') }
    if (!response.ok) throw fail(message+' (HTTP '+response.status+').')
    try { return await response.json() } catch { throw fail('Resposta inválida durante a autenticação.') }
}
function tokenRequest(form,fetchFile) {
    return request(base+'token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form)},'A Microsoft não autorizou a sessão',fetchFile)
}
async function authorize(config,openExternal,fetchFile = fetch) {
    if (!enabled(config)) throw fail('O login Microsoft não está disponível no momento.')
    const {verifier,challenge,state} = pkce()
    let timer, received, rejectCode, resolveCode
    const codePromise = new Promise((resolve,reject)=>{resolveCode=resolve;rejectCode=reject})
    // Attach a rejection handler immediately, even if the browser fails to open.
    codePromise.catch(()=>{})
    const server = http.createServer((req,res)=>{
        let url
        try { url = new URL(req.url,'http://localhost') } catch {res.writeHead(400);res.end();return}
        if (req.headers.host !== 'localhost:'+server.address().port || req.method !== 'GET' || url.pathname !== '/aurorion' || !stateMatches(state,url.searchParams.get('state'))) {
            res.writeHead(400,{'Content-Type':'text/plain'});res.end('Solicitação inválida.');return
        }
        if (received) {res.writeHead(409);res.end();return}
        received = true
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        res.end('Volte ao Aurorion Launcher. Você pode fechar esta janela.')
        const code = url.searchParams.get('code')
        if (!code || url.searchParams.has('error')) rejectCode(fail('Login cancelado ou não autorizado pela Microsoft.'))
        else resolveCode(code)
    })
    try {
        await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'localhost',resolve)})
        const redirectUri = 'http://localhost:'+server.address().port+'/aurorion'
        const url = new URL(base+'authorize')
        url.search = new URLSearchParams({client_id:config.microsoftClientId,response_type:'code',redirect_uri:redirectUri,
            scope,response_mode:'query',code_challenge:challenge,code_challenge_method:'S256',state,prompt:'select_account'}).toString()
        timer = setTimeout(()=>rejectCode(fail('Tempo de login expirado. Tente novamente.')),180000)
        await openExternal(url.toString())
        const code = await codePromise
        return await tokenRequest({client_id:config.microsoftClientId,grant_type:'authorization_code',code,redirect_uri:redirectUri,code_verifier:verifier,scope},fetchFile)
    } finally {clearTimeout(timer);server.closeAllConnections();server.close()}
}
async function minecraftSession(msToken,fetchFile = fetch) {
    const post = (url,body,msg)=>request(url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)},msg,fetchFile)
    const xbl = await post('https://user.auth.xboxlive.com/user/authenticate',{
        Properties:{AuthMethod:'RPS',SiteName:'user.auth.xboxlive.com',RpsTicket:'d='+msToken},
        RelyingParty:'http://auth.xboxlive.com',TokenType:'JWT'
    },'Não foi possível entrar no Xbox Live')
    if (!xbl?.Token) throw fail('Resposta Xbox Live incompleta.')
    const xsts = await post('https://xsts.auth.xboxlive.com/xsts/authorize',{
        Properties:{SandboxId:'RETAIL',UserTokens:[xbl.Token]},RelyingParty:'rp://api.minecraftservices.com/',TokenType:'JWT'
    },'Xbox não autorizou a conta; verifique perfil e permissões familiares')
    const identity = xsts.DisplayClaims?.xui?.[0]
    if (!identity?.uhs || !xsts.Token) throw fail('Resposta Xbox incompleta.')
    const mc = await post('https://api.minecraftservices.com/authentication/login_with_xbox',{
        identityToken:'XBL3.0 x='+identity.uhs+';'+xsts.Token
    },'Minecraft não autorizou a aplicação ou a conta')
    if (typeof mc.access_token !== 'string' || !Number.isFinite(mc.expires_in) || mc.expires_in <= 0) throw fail('Sessão Minecraft inválida.')
    const get = (endpoint,msg)=>request('https://api.minecraftservices.com/'+endpoint,{headers:{Authorization:'Bearer '+mc.access_token}},msg,fetchFile)
    const entitlements = await get('entitlements/mcstore','Não foi possível verificar a licença')
    if (!Array.isArray(entitlements?.items) || !entitlements.items.some(item=>['game_minecraft','product_minecraft'].includes(item.name))) throw fail('A conta não possui licença Minecraft Java reconhecida.')
    const profile = await get('minecraft/profile','Perfil Minecraft Java não encontrado')
    if (!/^[a-f0-9]{32}$/i.test(profile.id) || !/^[A-Za-z0-9_]{1,16}$/.test(profile.name)) throw fail('Perfil Minecraft inválido.')
    return {uuid:profile.id,name:profile.name,accessToken:mc.access_token,expiresAt:Date.now()+mc.expires_in*1000,xuid:identity.xid || ''}
}
const vaultPath = appData=>path.join(appData,'Aurorion','microsoft-session.bin')
async function login(config,appData,safeStorage,openExternal,fetchFile = fetch, switchAccount = false) {
    if (!enabled(config)) throw fail('O login Microsoft não está disponível no momento.')
    let ms
    if (!switchAccount && safeStorage.isEncryptionAvailable()) {
        let saved
        try {saved = JSON.parse(safeStorage.decryptString(await fs.readFile(vaultPath(appData))))} catch {}
        if (saved?.clientId === config.microsoftClientId && saved.refreshToken) {
            try {ms = await tokenRequest({client_id:config.microsoftClientId,grant_type:'refresh_token',refresh_token:saved.refreshToken,scope},fetchFile)}
            catch { /* prompt interactively; never reuse another application's credentials */ }
        }
    }
    if (!ms) ms = await authorize(config,openExternal,fetchFile)
    if (typeof ms.access_token !== 'string') throw fail('A Microsoft não retornou uma sessão válida.')
    const session = await minecraftSession(ms.access_token,fetchFile)
    if (safeStorage.isEncryptionAvailable() && ms.refresh_token) {
        await writeAtomic(vaultPath(appData),safeStorage.encryptString(JSON.stringify({clientId:config.microsoftClientId,refreshToken:ms.refresh_token})))
    }
    else if (switchAccount) await logout(appData)
    return session
}
async function logout(appData) {await fs.rm(vaultPath(appData),{force:true})}
module.exports = {enabled,pkce,stateMatches,authorize,minecraftSession,login,logout}
