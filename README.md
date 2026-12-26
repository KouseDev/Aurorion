# Aurorion Launcher

An independent, community-oriented Minecraft launcher for the Aurorion server, focused on straightforward setup and lightweight performance options. Built on [Helios Launcher](https://github.com/dscalzi/HeliosLauncher).

Launcher comunitário para o servidor Aurorion, com interface em português, preparação automática dos arquivos do jogo, personalização e opções de desempenho.

## Download / Baixar

**v0.4.2 — Windows x64, unsigned preview / prévia não assinada**

- [Releases](https://github.com/KouseDev/Aurorion/releases)
- [Verified CI build (source commit and test results)](https://github.com/KouseDev/Aurorion/actions/runs/49913257083)
- [Windows build artifact (GitHub login may be required; expires)](https://github.com/KouseDev/Aurorion/actions/runs/49913257083/artifacts/17051538589)

The installer is a testing preview, not a stable or digitally signed release. Keep Windows security enabled. Compare the accompanying SHA-256 file with the installer; a matching checksum checks integrity, not the publisher's identity or absence of malware. Do not bypass antivirus detections.

## Development preview / Prévia de desenvolvimento

**0.6.2 test branch** — Direct Microsoft login, AutoModpack synchronization and connection to Aurorion were confirmed by the maintainer on 0.6.1. The 0.6.2 preview improves startup failure reporting, account renewal and preparation; real-machine validation of the new version is still required. See [test instructions](HeliosLauncher-master/README.md). CI artifacts are available after the [Windows workflow](https://github.com/KouseDev/Aurorion/actions/workflows/build-windows.yml) succeeds.

Version **0.5.1** adds a separate Windows MSIX packaging path for a possible future Microsoft Store submission; the traditional NSIS installer remains available and unsigned. The development package uses a test identity, is not a published Store app, and must not be submitted or distributed as a trusted installer. See [Store preparation](HeliosLauncher-master/docs/MICROSOFT-STORE.md). Version **0.5.0** introduced a compact sidebar, a clean home screen with server status and community links, independent news and events tabs, a dedicated appearance page, organized settings (including RAM and managed download concurrency), and the existing static wallpaper gallery. Windows test builds are available via [GitHub Actions](https://github.com/KouseDev/Aurorion/actions/workflows/build-windows.yml) once CI succeeds. The last published release remains 0.4.2 until a newer preview is reviewed and published.

## Features / Recursos

- Minecraft 1.21.1, NeoForge 21.1.250, Java 21 and AutoModpack 5.0.0-rc.7.
- Automatic preparation of an isolated game installation, server status, repair, appearance and memory settings.
- Sign in using the system browser. Minecraft Java access and a valid profile are required.
- No automatic updates or launcher telemetry are enabled in this preview.

## Source and security / Código e segurança

- [Development, installation and testing](HeliosLauncher-master/README.md)
- [Automated Windows builds](.github/workflows/build-windows.yml)
- [Code signing policy / Política de assinatura](CODE_SIGNING.md)
- [Microsoft Store preparation / Preparação da Store](HeliosLauncher-master/docs/MICROSOFT-STORE.md)
- [Privacy policy / Política de privacidade](PRIVACY.md)
- [Release notes / Notas da versão](RELEASE_NOTES.md)
- [Report a problem](https://github.com/KouseDev/Aurorion/issues) (please remove personal information and tokens from logs).

SignPath Foundation declined the initial application because the project has not yet achieved sufficient public recognition. We may reapply later. The Microsoft Store MSIX distribution path is being prepared; no Store approval, signing or publisher identity is claimed.

## Licensing / Licença

The project source code follows the [MIT license](LICENSE), based on [Helios Launcher](https://github.com/dscalzi/HeliosLauncher) by Daniel D. Scalzi and contributors. The original notice is preserved in [LICENSE.txt](HeliosLauncher-master/LICENSE.txt). Third-party dependencies, Minecraft, NeoForge and AutoModpack retain their own licenses and terms.

Aurorion branding and bundled visual assets are not automatically covered by the software's MIT license. The maintainer has confirmed authorization to distribute the supplied logo and background with the launcher. This does not grant downstream sublicensing rights or establish that this is an official product of Aurorion Studios, Microsoft or Mojang. Asset attribution and underlying license documentation should be retained and confirmed before any code-signing eligibility review.

[Official server website](https://aurorionstudios.cloud/) · [Discord](https://discord.gg/63VTffYqby)
