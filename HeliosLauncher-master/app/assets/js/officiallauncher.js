const fs = require('node:fs/promises')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const run = promisify(execFile)

function getDirectories(appData) {
    const game = path.join(appData, 'Aurorion', 'game')
    return { minecraft: path.join(appData, '.minecraft'), game, mods: path.join(game, 'mods') }
}

function installerUrl(version) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Versão NeoForge inválida')
    return `https://maven.neoforged.net/releases/net/neoforged/neoforge/${version}/neoforge-${version}-installer.jar`
}

// Read only the local game version manifest, never account/profile credentials.
async function detectNeoForge(minecraftDir, server) {
    const id = `neoforge-${server.neoForgeVersion}`
    try {
        const manifestPath = path.join(minecraftDir, 'versions', id, `${id}.json`)
        const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
        return manifest.id === id && manifest.inheritsFrom === server.minecraftVersion
    } catch {
        return false
    }
}

async function getStatus(appData, server, platform = process.platform) {
    const dirs = getDirectories(appData)
    if (platform !== 'win32') return { supported: false, installed: false, gameDirectory: dirs.game }
    return { supported: true, installed: await detectNeoForge(dirs.minecraft, server), gameDirectory: dirs.game }
}

async function openModsFolder(appData, shell) {
    const { mods } = getDirectories(appData)
    await fs.mkdir(mods, { recursive: true })
    const error = await shell.openPath(mods)
    if (error) throw new Error(error)
}

// Invoke the official Start menu app by its registered ID. No shell input from renderer.
async function openOfficialLauncher(shell, platform = process.platform, env = process.env, execute = run) {
    if (platform !== 'win32') return { ok: false, message: 'A abertura automática está disponível somente no Windows. Abra o Minecraft Launcher pelo seu sistema.' }
    const script = "$ErrorActionPreference = 'Stop'; " +
        "$launcher = Get-StartApps | Where-Object { $_.Name -eq 'Minecraft Launcher' -or $_.AppID -like 'Microsoft.4297127D64EC6_*!*' -or $_.Name -like '*Minecraft*Launcher*' } | Select-Object -First 1; " +
        "if (-not $launcher) { exit 3 }; " +
        "Start-Process -FilePath explorer.exe -ArgumentList ('shell:AppsFolder\\' + $launcher.AppID)"
    try {
        await execute('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 })
        return { ok: true, message: 'Solicitação de abertura enviada. Selecione o perfil Aurorion no Minecraft Launcher.' }
    } catch {
        // Legacy desktop launcher installation; no guessed executable outside Program Files.
        for (const base of [env['ProgramFiles(x86)'], env.ProgramFiles].filter(Boolean)) {
            const exe = path.join(base, 'Minecraft Launcher', 'MinecraftLauncher.exe')
            try {
                if (!(await fs.stat(exe)).isFile()) continue
                const error = await shell.openPath(exe)
                if (!error) return { ok: true, message: 'Solicitação de abertura enviada. Selecione o perfil Aurorion no Minecraft Launcher.' }
            } catch { /* try another installation */ }
        }
        return { ok: false, message: 'Não foi possível abrir pelo Aurorion. Abra o Minecraft Launcher pelo menu Iniciar ou instale-o pelo link oficial.' }
    }
}

module.exports = { getDirectories, installerUrl, detectNeoForge, getStatus, openModsFolder, openOfficialLauncher }
