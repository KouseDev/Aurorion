// Requirements
const { app, BrowserWindow, ipcMain, Menu, shell, clipboard, safeStorage, nativeImage } = require('electron')
const updater = () => require('electron-updater').autoUpdater
const ejse                              = require('ejs-electron')
const fs                                = require('fs')
const isDev                             = require('./app/assets/js/isdev')
const path                              = require('path')
const { pathToFileURL }                 = require('url')
const { AZURE_CLIENT_ID, MSFT_OPCODE, MSFT_REPLY_TYPE, MSFT_ERROR, SHELL_OPCODE } = require('./app/assets/js/ipcconstants')
const LangLoader                        = require('./app/assets/js/langloader')
const officialLauncher = require('./app/assets/js/officiallauncher')
const autoModpack = require('./app/assets/js/automodpack')
const { prepareGame } = require('./app/assets/js/prepareGame')
const { PreparationError } = require('./app/assets/js/managedJava')
const aurorion = require('./app/aurorion-config.json')
const performance = require('./app/assets/js/performance')
const diagnostics = require('./app/assets/js/diagnostics')
const microsoft = require('./app/assets/js/microsoftLogin')

// Setup Lang
LangLoader.setupLanguage()

// Setup auto updater.
function initAutoUpdater(event, data) {
    const autoUpdater=updater()

    if(data){
        autoUpdater.allowPrerelease = true
    } else {
        // Defaults to true if application version contains prerelease components (e.g. 0.12.1-alpha.1)
        // autoUpdater.allowPrerelease = true
    }
    
    if(isDev){
        autoUpdater.autoInstallOnAppQuit = false
        autoUpdater.updateConfigPath = path.join(__dirname, 'dev-app-update.yml')
    }
    if(process.platform === 'darwin'){
        autoUpdater.autoDownload = false
    }
    autoUpdater.on('update-available', (info) => {
        event.sender.send('autoUpdateNotification', 'update-available', info)
    })
    autoUpdater.on('update-downloaded', (info) => {
        event.sender.send('autoUpdateNotification', 'update-downloaded', info)
    })
    autoUpdater.on('update-not-available', (info) => {
        event.sender.send('autoUpdateNotification', 'update-not-available', info)
    })
    autoUpdater.on('checking-for-update', () => {
        event.sender.send('autoUpdateNotification', 'checking-for-update')
    })
    autoUpdater.on('error', (err) => {
        event.sender.send('autoUpdateNotification', 'realerror', err)
    }) 
}

// Open channel to listen for update actions.
ipcMain.on('autoUpdateAction', (event, arg, data) => {
    // Updates automáticas serão configuradas em uma fase posterior.
    if (!require('./app/aurorion-config.json').autoUpdatesEnabled) return
    const autoUpdater=updater()
    switch(arg){
        case 'initAutoUpdater':
            console.log('Initializing auto updater.')
            initAutoUpdater(event, data)
            event.sender.send('autoUpdateNotification', 'ready')
            break
        case 'checkForUpdate':
            autoUpdater.checkForUpdates()
                .catch(err => {
                    event.sender.send('autoUpdateNotification', 'realerror', err)
                })
            break
        case 'allowPrereleaseChange':
            if(!data){
                const preRelComp = require('semver').prerelease(app.getVersion())
                if(preRelComp != null && preRelComp.length > 0){
                    autoUpdater.allowPrerelease = true
                } else {
                    autoUpdater.allowPrerelease = data
                }
            } else {
                autoUpdater.allowPrerelease = data
            }
            break
        case 'installUpdateNow':
            autoUpdater.quitAndInstall()
            break
        default:
            console.log('Unknown argument', arg)
            break
    }
})
// Redirect distribution index event from preloader to renderer.
ipcMain.on('distributionIndexDone', (event, res) => {
    event.sender.send('distributionIndexDone', res)
})

// Handle trash item.
ipcMain.handle(SHELL_OPCODE.TRASH_ITEM, async (event, ...args) => {
    try {
        await shell.trashItem(args[0])
        return {
            result: true
        }
    } catch(error) {
        return {
            result: false,
            error: error
        }
    }
})

// Disable hardware acceleration.
// https://electronjs.org/docs/tutorial/offscreen-rendering
app.disableHardwareAcceleration()


const REDIRECT_URI_PREFIX = 'https://login.microsoftonline.com/common/oauth2/nativeclient?'

// Microsoft Auth Login
let msftAuthWindow
let msftAuthSuccess
let msftAuthViewSuccess
let msftAuthViewOnClose
ipcMain.on(MSFT_OPCODE.OPEN_LOGIN, (ipcEvent, ...arguments_) => {
    if (aurorion.launchMode === 'official' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(AZURE_CLIENT_ID)) {
        ipcEvent.reply(MSFT_OPCODE.REPLY_LOGIN, MSFT_REPLY_TYPE.ERROR, MSFT_ERROR.NOT_FINISHED, arguments_[1])
        return
    }
    if (msftAuthWindow) {
        ipcEvent.reply(MSFT_OPCODE.REPLY_LOGIN, MSFT_REPLY_TYPE.ERROR, MSFT_ERROR.ALREADY_OPEN, msftAuthViewOnClose)
        return
    }
    msftAuthSuccess = false
    msftAuthViewSuccess = arguments_[0]
    msftAuthViewOnClose = arguments_[1]
    msftAuthWindow = new BrowserWindow({
        title: LangLoader.queryJS('index.microsoftLoginTitle'),
        backgroundColor: '#222222',
        width: 520,
        height: 600,
        frame: true,
        icon: getPlatformIcon('aurorion-logo')
    })

    msftAuthWindow.on('closed', () => {
        msftAuthWindow = undefined
    })

    msftAuthWindow.on('close', () => {
        if(!msftAuthSuccess) {
            ipcEvent.reply(MSFT_OPCODE.REPLY_LOGIN, MSFT_REPLY_TYPE.ERROR, MSFT_ERROR.NOT_FINISHED, msftAuthViewOnClose)
        }
    })

    msftAuthWindow.webContents.on('did-navigate', (_, uri) => {
        if (uri.startsWith(REDIRECT_URI_PREFIX)) {
            let queryMap = {}
            
            new URL(uri).searchParams.forEach((v, k) => {
                queryMap[k] = v;
            });

            ipcEvent.reply(MSFT_OPCODE.REPLY_LOGIN, MSFT_REPLY_TYPE.SUCCESS, queryMap, msftAuthViewSuccess)

            msftAuthSuccess = true
            msftAuthWindow.close()
            msftAuthWindow = null
        }
    })

    msftAuthWindow.removeMenu()
    msftAuthWindow.loadURL(`https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?prompt=select_account&client_id=${AZURE_CLIENT_ID}&response_type=code&scope=XboxLive.signin%20offline_access&redirect_uri=https://login.microsoftonline.com/common/oauth2/nativeclient`)
})

// Microsoft Auth Logout
let msftLogoutWindow
let msftLogoutSuccess
let msftLogoutSuccessSent
ipcMain.on(MSFT_OPCODE.OPEN_LOGOUT, (ipcEvent, uuid, isLastAccount) => {
    if (aurorion.launchMode === 'official') return
    if (msftLogoutWindow) {
        ipcEvent.reply(MSFT_OPCODE.REPLY_LOGOUT, MSFT_REPLY_TYPE.ERROR, MSFT_ERROR.ALREADY_OPEN)
        return
    }

    msftLogoutSuccess = false
    msftLogoutSuccessSent = false
    msftLogoutWindow = new BrowserWindow({
        title: LangLoader.queryJS('index.microsoftLogoutTitle'),
        backgroundColor: '#222222',
        width: 520,
        height: 600,
        frame: true,
        icon: getPlatformIcon('aurorion-logo')
    })

    msftLogoutWindow.on('closed', () => {
        msftLogoutWindow = undefined
    })

    msftLogoutWindow.on('close', () => {
        if(!msftLogoutSuccess) {
            ipcEvent.reply(MSFT_OPCODE.REPLY_LOGOUT, MSFT_REPLY_TYPE.ERROR, MSFT_ERROR.NOT_FINISHED)
        } else if(!msftLogoutSuccessSent) {
            msftLogoutSuccessSent = true
            ipcEvent.reply(MSFT_OPCODE.REPLY_LOGOUT, MSFT_REPLY_TYPE.SUCCESS, uuid, isLastAccount)
        }
    })
    
    msftLogoutWindow.webContents.on('did-navigate', (_, uri) => {
        if(uri.startsWith('https://login.microsoftonline.com/common/oauth2/v2.0/logoutsession')) {
            msftLogoutSuccess = true
            setTimeout(() => {
                if(!msftLogoutSuccessSent) {
                    msftLogoutSuccessSent = true
                    ipcEvent.reply(MSFT_OPCODE.REPLY_LOGOUT, MSFT_REPLY_TYPE.SUCCESS, uuid, isLastAccount)
                }

                if(msftLogoutWindow) {
                    msftLogoutWindow.close()
                    msftLogoutWindow = null
                }
            }, 5000)
        }
    })
    
    msftLogoutWindow.removeMenu()
    msftLogoutWindow.loadURL('https://login.microsoftonline.com/common/oauth2/v2.0/logout')
})

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let win

// Only the trusted Aurorion renderer may request these fixed actions.
function assertOfficialSender(event) {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || aurorion.launchMode !== 'official') {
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
            const { getServerStatus } = require('helios-core/mojang')
            const { players } = await getServerStatus(767, host, Number(port))
            return { online: players.online, max: players.max }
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

let preparation = null
function prepareOnce(event, independent = false, repair = false) {
    if (!preparation) {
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
                    report({stage:6,message:'Autenticando sua conta Microsoft pelo navegador...',percent:null})
                    const session = await microsoft.login(aurorion, appData, safeStorage, url => shell.openExternal(url))
                    const plan = directGame.buildLaunchPlan(prepared,session,aurorion)
                    const pid = await directGame.spawnGame(plan)
                    await diagnostics.record(appData,'game-started','PID '+pid)
                    return {ok:true, independent:true, close:settings.closeAfterLaunch,message:'Minecraft iniciou. Boa jornada!'}
                }
                const result = await prepareGame(appData, aurorion, report, {settings})
                if (!result.ok) {await diagnostics.record(appData,'official-needs-initialization');return result}
                const opened = await officialLauncher.openOfficialLauncher(shell)
                await diagnostics.record(appData, opened.ok ? 'official-open-requested' : 'official-open-failed')
                return {ok:true, launcherOpened:opened.ok, message:'Instalação concluída. '+opened.message}
            } catch (error) {
                // Do not log raw exceptions, request bodies, tokens or argument arrays.
                await diagnostics.record(appData,'preparation-failed','stage '+lastStage+' / '+(error.code && /^[A-Z_0-9]+$/.test(error.code) ? error.code : 'ERROR'))
                return {ok:false, message:error instanceof PreparationError || error instanceof autoModpack.AutoModpackError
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
        case 'logout-direct':
            if (preparation) return {ok:false,message:'Aguarde o término da preparação.'}
            await microsoft.logout(appData)
            return {ok:true,message:'Sessão local removida.'}
        case 'close-after-game':
            // UI closes only after its own successful direct launch (explicit setting).
            if (!preparation) app.quit()
            return {ok:true}
        case 'copy-ip':
            clipboard.writeText(aurorion.server.address)
            return { ok: true, message: 'IP do servidor copiado.' }
        case 'copy-directory':
            clipboard.writeText(officialLauncher.getDirectories(appData).game)
            return { ok: true, message: 'Diretório de jogo copiado.' }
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
    return {settings:await performance.read(app.getPath('appData')),limits:performance.limits(),directEnabled:microsoft.enabled(aurorion)}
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
ipcMain.handle('aurorion:appearance-reset', event =>
    appearanceMutation(event,(a,dir)=>a.reset(dir)))

let legacyRemoteInitialized=false
function createWindow() {
    const officialMode = aurorion.launchMode === 'official'

    win = new BrowserWindow({
        width: 1200,
        height: 720,
        minWidth: 960,
        minHeight: 600,
        icon: getPlatformIcon('aurorion-logo'),
        frame: false,
        webPreferences: {
            preload: path.join(__dirname, 'app', 'assets', 'js', officialMode ? 'officialPreload.js' : 'preloader.js'),
            nodeIntegration: !officialMode,
            contextIsolation: officialMode,
            sandbox: officialMode
        },
        backgroundColor: '#171614'
    })
    if (!officialMode) {
        const remoteMain=require('@electron/remote/main')
        // Initialize only for the legacy UI, never for the lightweight mode.
        if(!legacyRemoteInitialized){remoteMain.initialize();legacyRemoteInitialized=true}
        remoteMain.enable(win.webContents)
    }

    const data = {
        bkid: 0,
        aurorion: require('./app/aurorion-config.json'),
        lang: (str, placeHolders) => LangLoader.queryEJS(str, placeHolders)
    }
    Object.entries(data).forEach(([key, val]) => ejse.data(key, val))

    win.webContents.on('will-navigate', event => event.preventDefault())
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (!officialMode && url.startsWith('https://')) shell.openExternal(url)
        return { action: 'deny' }
    })
    if (process.argv.includes('--aurorion-startup-smoke')) require('./tests/startup-smoke').attach(win, app)
    win.loadURL(pathToFileURL(path.join(__dirname, 'app', 'app.ejs')).toString())

    /*win.once('ready-to-show', () => {
        win.show()
    })*/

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
    const smokeDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'aurorion-smoke-'))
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
