// Isolated Aurorion launcher. Legacy Helios integration is retained in repository
// source only; it is neither loaded nor packaged in this release.
const { app, BrowserWindow, ipcMain, Menu, shell, clipboard, safeStorage, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const officialLauncher = require('./app/assets/js/officiallauncher')
const autoModpack = require('./app/assets/js/automodpack')
const { prepareGame } = require('./app/assets/js/prepareGame')
const { PreparationError } = require('./app/assets/js/managedJava')
const aurorion = require('./app/aurorion-config.json')
const performance = require('./app/assets/js/performance')
const diagnostics = require('./app/assets/js/diagnostics')
const microsoft = require('./app/assets/js/microsoftLogin')
const viewURL = pathToFileURL(path.join(__dirname,'app','official.html')).toString()

if(aurorion.launchMode!=='official')throw new Error('Modo do launcher não suportado.')
app.disableHardwareAcceleration()

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let win

// Only the trusted Aurorion renderer may request these fixed actions.
function assertOfficialSender(event) {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== viewURL) {
        throw new Error('Ação indisponível')
    }
}

ipcMain.handle('aurorion:official-status', async event => {
    assertOfficialSender(event)
    const appData = app.getPath('appData')
    const result = await officialLauncher.getStatus(appData, aurorion.server)
    if (result.supported) {
        result.autoModpack = await autoModpack.status(officialLauncher.getDirectories(appData).mods, aurorion.autoModpack)
    }
    return result
})

// Lightweight, optional status check; never a prerequisite for showing the launcher.
let serverStatusRequest
ipcMain.handle('aurorion:server-status', async event => {
    assertOfficialSender(event)
    if (!serverStatusRequest) {
        const [host, port] = aurorion.server.address.split(':')
        serverStatusRequest = Promise.resolve().then(async () => {
            return require('./app/assets/js/serverstatus').getStatus(host, Number(port))
        }).catch(() => null).finally(() => { serverStatusRequest = null })
    }
    return serverStatusRequest
})

ipcMain.handle('aurorion:window-action', (event, action) => {
    assertOfficialSender(event)
    if (action === 'close') win.close()
    else if (action === 'minimize') win.minimize()
    else if (action === 'maximize') {
        if (win.isMaximized()) win.unmaximize()
        else win.maximize()
    } else throw new Error('Ação desconhecida')
})

ipcMain.handle('aurorion:external-link', async (event, url) => {
    assertOfficialSender(event)
    if (![aurorion.siteUrl, aurorion.wikiUrl, aurorion.eventsUrl, aurorion.officialLinksUrl, aurorion.discordUrl].includes(url)) {
        throw new Error('Link não permitido')
    }
    await shell.openExternal(url)
})

let currentSession = null
let signingIn = null
let authController = null
let authInteractive = false
function accountName() {
    return currentSession?.expiresAt > Date.now()+60000 ? currentSession.name : null
}
async function signIn(appData, switchAccount = false, interactive = true) {
    if (!switchAccount && accountName()) return currentSession
    if(signingIn)throw new PreparationError('Aguarde a verificação da conta ou cancele o login.')
    const controller=new AbortController()
    authController=controller
    authInteractive=interactive
    signingIn=microsoft.login(aurorion,appData,safeStorage,url=>shell.openExternal(url),fetch,switchAccount,{signal:controller.signal,interactive})
    try{
        const next=await signingIn
        if(next)currentSession=next
        return next
    }finally{signingIn=null;authController=null;authInteractive=false}
}
let preparation = null
let closeAfterGameAllowed = false
function prepareOnce(event, independent = false, repair = false) {
    if (signingIn) return {ok:false,message:'Aguarde o login.'}
    if (!preparation) {
        closeAfterGameAllowed = false
        const appData = app.getPath('appData')
        let lastStage = -1
        const report = progress => {
            if (progress.stage !== lastStage) {
                lastStage = progress.stage
                void diagnostics.record(appData, 'stage', String(lastStage))
            }
            if (!event.sender.isDestroyed()) event.sender.send('aurorion:prepare-progress', progress)
        }
        preparation = (async () => {
            try {
                await diagnostics.record(appData, repair ? 'repair-start' : independent ? 'independent-start' : 'official-start')
                const settings = await performance.read(appData)
                if (independent) {
                    const directGame=require('./app/assets/js/directGame')
                    const prepared = await directGame.prepareIndependent(appData, aurorion, report, {settings,repair})
                    if (repair || !microsoft.enabled(aurorion)) {
                        await diagnostics.record(appData, repair?'repair-complete':'independent-prepared')
                        return {ok:true, independent:true, message:repair?'Verificação e reparação concluídas.':'Arquivos verificados com sucesso.'}
                    }
                    report({stage:6,message:'Verificando sua conta Microsoft...',percent:null,cancelLogin:true})
                    const session = await signIn(appData)
                    report({stage:6,message:'Iniciando Minecraft…',percent:null})
                    const plan = directGame.buildLaunchPlan(prepared,session,aurorion)
                    await diagnostics.record(appData,'game-launch','RAM '+settings.ram+' MiB')
                    const result=await directGame.spawnGame(plan,undefined,{
                        report,
                        onLateExit:settings.closeAfterLaunch?undefined:details=>diagnostics.record(appData,'game-exit','code '+details.exit+' / '+details.cause)
                    })
                    await diagnostics.record(appData,'game-started','PID '+result.pid+' / '+(result.ready?'connection-attempt':'startup-observation-timeout'))
                    closeAfterGameAllowed = settings.closeAfterLaunch
                    return {ok:true, name:session.name, independent:true, close:settings.closeAfterLaunch,message:result.ready?'Minecraft iniciou. Boa jornada!':'Minecraft está executando; aguarde o carregamento do modpack.'}
                }
                const result = await prepareGame(appData, aurorion, report, {settings})
                if (!result.ok) {await diagnostics.record(appData,'official-needs-initialization');return result}
                const opened = await officialLauncher.openOfficialLauncher(shell)
                await diagnostics.record(appData, opened.ok ? 'official-open-requested' : 'official-open-failed')
                closeAfterGameAllowed = opened.ok && settings.closeAfterOfficial
                return {ok:true, launcherOpened:opened.ok, close:closeAfterGameAllowed, message:'Instalação concluída. '+opened.message}
            } catch (error) {
                // Do not log raw exceptions, request bodies, tokens or argument arrays.
                if(error.gameExit)await diagnostics.record(appData,'game-exited-startup','code '+error.gameExit.exit+' / '+error.gameExit.cause)
                await diagnostics.record(appData,'preparation-failed','stage '+lastStage+' / '+(error.code && /^[A-Z_0-9]+$/.test(error.code) ? error.code : 'ERROR'))
                return {ok:false, gameExited:!!error.gameExit, message:error instanceof PreparationError || error instanceof autoModpack.AutoModpackError
                    ? error.message : 'Não foi possível preparar o jogo. Verifique a conexão, o espaço em disco e se o Minecraft está fechado. Consulte Diagnóstico nas configurações.'}
            }
        })().finally(() => { preparation = null })
    }
    return preparation
}

ipcMain.handle('aurorion:official-action', async (event, action) => {
    assertOfficialSender(event)
    const appData = app.getPath('appData')
    switch (action) {
        case 'repair-game':
            if (process.platform !== 'win32') return {ok:false,message:'A reparação está disponível no Windows.'}
            return prepareOnce(event,true,true)
        case 'prepare-independent':
            if (process.platform !== 'win32') return {ok:false,message:'A verificação de arquivos está disponível no Windows.'}
            return prepareOnce(event,true)
        case 'open-diagnostics': {
            await diagnostics.record(appData,'diagnostics-open')
            const error = await shell.openPath(diagnostics.file(appData))
            return {ok:!error,message:error?'Não foi possível abrir o diagnóstico.':'Diagnóstico aberto.'}
        }
        case 'cancel-login':
            if(authController)authController.abort()
            return {ok:true,message:'Cancelando login…'}
        case 'restore-direct':
            if(process.platform!=='win32'||!microsoft.enabled(aurorion)||preparation||signingIn)return {ok:false}
            try{
                const restored=await signIn(appData,false,false)
                return {ok:!!restored,name:restored?.name||null}
            }catch{return {ok:false}}
        case 'login-direct':
        case 'switch-direct':
            if (process.platform !== 'win32' || !microsoft.enabled(aurorion)) return {ok:false,message:'Login indisponível.'}
            if(preparation)return {ok:false,message:'Aguarde a operação atual.'}
            if(signingIn&&!authInteractive){
                // A user-triggered login takes precedence over background refresh.
                authController?.abort()
                await signingIn.catch(()=>{})
            }
            if(signingIn)return {ok:false,message:'Aguarde a operação atual.'}
            try {
                const {name} = await signIn(appData,action === 'switch-direct')
                return {ok:true,name}
            } catch (error) {
                return {ok:false,message:error instanceof PreparationError ? error.message : 'Não foi possível entrar. Verifique o navegador e tente novamente.'}
            }
        case 'logout-direct':
            if (signingIn) return {ok:false,message:'Aguarde o login.'}
            if (preparation) return {ok:false,message:'Aguarde o término da preparação.'}
            await microsoft.logout(appData)
            currentSession = null
            return {ok:true,message:'Sessão local removida.'}
        case 'close-after-game':
            // Close only after an accepted launcher-open request or successful direct launch (explicit setting).
            if (!preparation && closeAfterGameAllowed) { closeAfterGameAllowed = false; app.quit(); return {ok:true} }
            return {ok:false}
        case 'copy-ip':
            clipboard.writeText(aurorion.server.address)
            return { ok: true, message: 'IP do servidor copiado.' }
        case 'copy-directory':
            clipboard.writeText(officialLauncher.getDirectories(appData).game)
            return { ok: true, message: 'Diretório de jogo copiado.' }
        case 'open-game': {
            const game=officialLauncher.getDirectories(appData).game
            await fs.promises.mkdir(game,{recursive:true})
            const error=await shell.openPath(game)
            return {ok:!error,message:error?'Não foi possível abrir a pasta do jogo.':'Pasta do jogo aberta.'}
        }
        case 'open-mods':
            if (process.platform !== 'win32') return { ok: false, message: 'O perfil guiado é destinado ao Windows.' }
            await officialLauncher.openModsFolder(appData, shell)
            return { ok: true, message: 'Pasta isolada de mods do Aurorion aberta.' }
        case 'official-launcher':
            return officialLauncher.openOfficialLauncher(shell)
        case 'download-automodpack':
            await shell.openExternal(aurorion.autoModpack.releaseUrl)
            return { ok: true, message: 'Versão oficial aberta. Se baixar manualmente, use a pasta de mods do Aurorion.' }
        case 'prepare-launch':
            if (process.platform !== 'win32') return { ok: false, message: 'A preparação automática está disponível somente no Windows.' }
            return prepareOnce(event,microsoft.enabled(aurorion))
        case 'download-neoforge':
            await shell.openExternal(officialLauncher.installerUrl(aurorion.server.neoForgeVersion))
            return { ok: true, message: 'Download solicitado no navegador. Execute o instalador com Java 21.' }
        case 'download-minecraft':
            await shell.openExternal('https://www.minecraft.net/pt-br/download')
            return { ok: true, message: 'Página oficial aberta no navegador.' }
        default:
            throw new Error('Ação desconhecida')
    }
})

ipcMain.handle('aurorion:performance-get', async event => {
    assertOfficialSender(event)
    return {settings:await performance.read(app.getPath('appData')),limits:performance.limits(),name:accountName(),directEnabled:microsoft.enabled(aurorion)}
})
ipcMain.handle('aurorion:performance-save', async (event,input) => {
    assertOfficialSender(event)
    if (preparation) throw new Error('Aguarde a preparação')
    return performance.save(app.getPath('appData'),input)
})

// Fixed local paths only; the renderer cannot ask the main process to read arbitrary files.
const appearance = () => require('./app/assets/js/appearance')
let appearanceQueue=Promise.resolve()
function appearanceMutation(event, action) {
    assertOfficialSender(event)
    if (preparation) throw new Error('Aguarde a preparação')
    const task = appearanceQueue.then(()=>action(appearance(),app.getPath('appData')))
    appearanceQueue = task.catch(()=>{})
    return task
}
ipcMain.handle('aurorion:appearance-get', async event => {
    assertOfficialSender(event)
    await appearanceQueue
    return appearance().read(app.getPath('appData'))
})
ipcMain.handle('aurorion:appearance-save', (event,input) =>
    appearanceMutation(event,(a,dir)=>a.save(dir,input)))
ipcMain.handle('aurorion:appearance-background', (event,bytes) =>
    appearanceMutation(event,(a,dir)=>a.setBackground(dir,bytes,(buffer,info)=>{
        const image=nativeImage.createFromBuffer(buffer)
        const size=image.getSize()
        return !image.isEmpty()&&size.width===info.width&&size.height===info.height
    })))
ipcMain.handle('aurorion:appearance-clear', event =>
    appearanceMutation(event,(a,dir)=>a.clearBackground(dir)))
ipcMain.handle('aurorion:appearance-select', (event,slot) =>
    appearanceMutation(event,(a,dir)=>a.selectBackground(dir,slot)))
ipcMain.handle('aurorion:appearance-remove', (event,slot) =>
    appearanceMutation(event,(a,dir)=>a.removeBackground(dir,slot)))
ipcMain.handle('aurorion:appearance-reset', event =>
    appearanceMutation(event,(a,dir)=>a.reset(dir)))

// Optional reads occur only when their dialogs are used.
let storageRequest,newsRequest
ipcMain.handle('aurorion:storage', event => {
    assertOfficialSender(event)
    if(!storageRequest)storageRequest=require('./app/assets/js/storage').inspectStorage(app.getPath('appData')).finally(()=>{storageRequest=null})
    return storageRequest
})
ipcMain.handle('aurorion:news', (event,refresh) => {
    assertOfficialSender(event)
    const news=require('./app/assets/js/news')
    if(refresh!==true)return news.local()
    if(!newsRequest)newsRequest=news.refresh().finally(()=>{newsRequest=null})
    return newsRequest
})
function createWindow() {
    win = new BrowserWindow({
        width: 1200,
        height: 720,
        minWidth: 960,
        minHeight: 600,
        icon: getPlatformIcon('aurorion-logo'),
        frame: false,
        webPreferences: {
            preload: path.join(__dirname, 'app', 'assets', 'js', 'officialPreload.js'),
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            webviewTag: false,
            devTools: !app.isPackaged
        },
        backgroundColor: '#12101a'
    })

    const contents=win.webContents, session=contents.session
    session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
    session.setPermissionCheckHandler(()=>false)
    session.setDevicePermissionHandler(()=>false)
    session.setDisplayMediaRequestHandler((_request,callback)=>callback({}))
    session.on('will-download',event=>event.preventDefault())
    contents.on('will-navigate', event => event.preventDefault())
    contents.on('will-frame-navigate',event=>event.preventDefault())
    contents.on('will-attach-webview',event=>event.preventDefault())
    contents.setWindowOpenHandler(()=>({action:'deny'}))
    if (process.argv.includes('--aurorion-startup-smoke')) require('./tests/startup-smoke').attach(win, app)
    win.loadURL(viewURL).catch(()=>app.exit(1))

    win.removeMenu()

    win.resizable = true

    win.on('close', event => { if (preparation) event.preventDefault() })
    win.on('closed', () => {
        win = null
    })
}

function createMenu() {
    
    if(process.platform === 'darwin') {

        // Extend default included application menu to continue support for quit keyboard shortcut
        let applicationSubMenu = {
            label: 'Application',
            submenu: [{
                label: 'About Application',
                selector: 'orderFrontStandardAboutPanel:'
            }, {
                type: 'separator'
            }, {
                label: 'Quit',
                accelerator: 'Command+Q',
                click: () => {
                    app.quit()
                }
            }]
        }

        // New edit menu adds support for text-editing keyboard shortcuts
        let editSubMenu = {
            label: 'Edit',
            submenu: [{
                label: 'Undo',
                accelerator: 'CmdOrCtrl+Z',
                selector: 'undo:'
            }, {
                label: 'Redo',
                accelerator: 'Shift+CmdOrCtrl+Z',
                selector: 'redo:'
            }, {
                type: 'separator'
            }, {
                label: 'Cut',
                accelerator: 'CmdOrCtrl+X',
                selector: 'cut:'
            }, {
                label: 'Copy',
                accelerator: 'CmdOrCtrl+C',
                selector: 'copy:'
            }, {
                label: 'Paste',
                accelerator: 'CmdOrCtrl+V',
                selector: 'paste:'
            }, {
                label: 'Select All',
                accelerator: 'CmdOrCtrl+A',
                selector: 'selectAll:'
            }]
        }

        // Bundle submenus into a single template and build a menu object with it
        let menuTemplate = [applicationSubMenu, editSubMenu]
        let menuObject = Menu.buildFromTemplate(menuTemplate)

        // Assign it to the application
        Menu.setApplicationMenu(menuObject)

    }

}

function getPlatformIcon(filename){
    let ext
    switch(process.platform) {
        case 'win32':
            ext = 'ico'
            break
        case 'darwin':
        case 'linux':
        default:
            ext = 'png'
            break
    }

    return path.join(__dirname, 'app', 'assets', 'images', `${filename}.${ext}`)
}

if (process.argv.includes('--aurorion-startup-smoke')) {
    // On the Windows CI runner only, use a new AppData directory to verify the
    // MSIX process can share its files with an unpackaged process. No player data.
    const msixSmoke = process.argv.includes('--aurorion-msix-smoke')
    if (msixSmoke && !process.windowsStore) app.exit(1)
    const smokeDir = msixSmoke
        ? fs.mkdtempSync(path.join(app.getPath('appData'), 'aurorion-msix-smoke-'))
        : fs.mkdtempSync(path.join(require('os').tmpdir(), 'aurorion-smoke-'))
    app.setPath('appData', smokeDir)
}
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('ready', createWindow)
app.on('ready', createMenu)

app.on('window-all-closed', () => {
    // On macOS it is common for applications and their menu bar
    // to stay active until the user quits explicitly with Cmd + Q
    if (process.platform !== 'darwin') {
        app.quit()
    }
})

app.on('activate', () => {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (win === null) {
        createWindow()
    }
})
