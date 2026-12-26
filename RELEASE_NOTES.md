# Aurorion Launcher 0.6.2 — prévia de desenvolvimento

- Mantém a interface, autenticação Microsoft própria e Minecraft 1.21.1 / NeoForge 21.1.250 / AutoModpack 5.0.0-rc.7.
- Melhor acompanhamento da inicialização (até 60 segundos), diagnóstico local de possíveis falhas e botão para abrir logs e relatórios.
- Verificação dos arquivos gerados do NeoForge antes de jogar, menos gravações repetidas, concorrência automática consciente da memória e preservação das opções gráficas.
- Renovação silenciosa do login local e cancelamento da autenticação.
- Sem assinatura pública ou atualização automática. A 0.6.1 teve funcionamento real confirmado pelo mantenedor; a 0.6.2 exige teste em máquinas reais, inclusive do fechamento inesperado relatado.

Build de teste: [GitHub Actions](https://github.com/KouseDev/Aurorion/actions/workflows/build-windows.yml). Não desative as proteções do Windows.

---

# Aurorion Launcher 0.4.2 — Windows preview

**Unsigned experimental build / Prévia de testes não assinada**

- Updated Electron and build dependencies; improved download, archive extraction and status-query validation.
- Added a guided Windows installer in Brazilian Portuguese and SHA-256 verification file.
- Preserves the existing interface, appearance customization, performance presets and isolated installation preparation.
- The official Minecraft Launcher is still needed for sign-in and conventional play. Direct sign-in and launch are disabled pending Minecraft API authorization and testing.
- Windows installation, preparation and independent-installation checks passed in the linked CI run using test data. Live game login, first AutoModpack synchronization and memory consumption on actual player PCs have not been validated.

[Build run and tests](https://github.com/KouseDev/Aurorion/actions/runs/49913257083)

The installer is not yet signed. Keep antivirus enabled. The accompanying SHA-256 checks download integrity, not publisher identity. If Windows detects malware, investigate the detection rather than disabling protection.

[Privacy policy](https://github.com/KouseDev/Aurorion/blob/main/PRIVACY.md) · [Code signing policy](https://github.com/KouseDev/Aurorion/blob/main/CODE_SIGNING.md). SignPath Foundation approval has been requested but is not yet confirmed.
