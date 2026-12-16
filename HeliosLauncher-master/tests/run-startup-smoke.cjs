const path = require('node:path')
const { spawn } = require('node:child_process')

const executable = process.env.AURORION_TEST_EXECUTABLE || path.resolve(__dirname, '../dist/win-unpacked/Aurorion Launcher.exe')
const child = spawn(executable, ['--aurorion-startup-smoke'], { stdio: 'inherit', windowsHide: true })
const watchdog = setTimeout(() => {
    console.error('Packaged launcher did not exit within 60 seconds')
    child.kill()
    process.exitCode = 1
}, 60000)
child.on('error', error => {
    console.error(error)
    clearTimeout(watchdog)
    process.exitCode = 1
})
child.on('exit', code => {
    clearTimeout(watchdog)
    if (code !== 0) {
        console.error('Packaged startup failed. Exit code:', code)
        process.exitCode = 1
    } else {
        console.log('Packaged Windows launcher: startup and setup smoke test passed.')
    }
})
