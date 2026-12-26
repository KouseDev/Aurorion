# Privacy policy / Política de privacidade

**Last updated / Atualização: 2026-12-26 — versions 0.4.2–0.6.2 previews**

## English

**Scope.** This describes the Aurorion Launcher preview distributed by the maintainers of this repository. The Minecraft Launcher, Minecraft game, Aurorion server, AutoModpack and linked websites are separate services with their own data practices.

**Local data.** The launcher stores setup files, game files, downloaded Java, performance preferences, server configuration, logs and appearance preferences under the user's Minecraft and/or Aurorion application folders. A wallpaper selected by the user is resized and copied locally; it is not uploaded. Diagnostic logs record setup stages and error codes. The user may choose to share logs for support; review them and remove personal data before doing so. The installer preserves game data by default when uninstalling. Users can reset appearance preferences in the launcher or remove the relevant local folders after backing up their game data.

**Connections.** The launcher periodically queries the Aurorion Minecraft server to display availability and online player counts. When preparing or repairing the game, it contacts the relevant distribution servers, including Minecraft/Mojang, NeoForge, Eclipse Adoptium and Modrinth; their operators can receive IP addresses and standard network request information. Links to Aurorion, its wiki, events and Discord open in the system browser. The official Minecraft Launcher, game and AutoModpack may make their own network connections. The launcher does not send diagnostic logs or custom wallpapers to a launcher-operated telemetry service, and automatic app updates are disabled in this preview.

**Accounts (0.6.0).** Sign-in opens Microsoft in your browser. Microsoft, Xbox and Minecraft services process authentication, game access and profile requests. The launcher displays your player name and passes the Minecraft access token to the game as a process argument. When available, a refresh token is encrypted locally with Windows protection in %APPDATA%/Aurorion/microsoft-session.bin until replaced or removed. Use Settings → Remover login local before uninstalling. This does not sign out your browser.

**Contact.** Questions about this launcher can be submitted via [GitHub Issues](https://github.com/KouseDev/Aurorion/issues). Do not post private information, credentials or unredacted logs publicly.

**Version 0.4.3 changes.** Up to eight optimized wallpapers and the active selection are saved locally. Display and reduced-motion preferences also stay local. Storage measurement reads file sizes on demand in the private Aurorion directories; its results are not transmitted. The optional manual news refresh requests a small text-only feed from raw.githubusercontent.com; GitHub may receive the requesting IP address and ordinary request metadata. No background news requests or telemetry are added.

**Version 0.5.0 changes.** The new interface reorganizes existing features, and the selected managed download concurrency is stored locally. No new background requests or data collection are introduced.

**Version 0.5.1 changes.** MSIX packaging preparation adds no application telemetry or new network requests. The Microsoft Store and Partner Center are separate services; any future Store distribution follows their own data practices, including identity verification of the developer.

**Version 0.6.2 changes.** The launcher may attempt to renew its saved Microsoft session silently at startup; it will not open a browser unless interactive sign-in is requested. During game startup, it reads bounded portions of local Minecraft logs/reports to classify failures. The launcher's diagnostic log records exit codes and fixed categories, never raw game log contents or account tokens. No automatic upload or update is enabled.

## Português (Brasil)

**Escopo.** Esta política descreve a prévia do Aurorion Launcher mantida neste repositório. O Minecraft Launcher, o jogo, o servidor Aurorion, o AutoModpack e os sites externos têm suas próprias práticas de privacidade.

**Dados locais.** O launcher mantém arquivos de preparação, Java, jogo, servidor, configurações de desempenho e aparência e registros de diagnóstico nas pastas do Aurorion e/ou Minecraft. Uma imagem escolhida como fundo é redimensionada e copiada no próprio computador, sem envio. Os registros podem conter etapas e códigos de erro; revise-os antes de compartilhar. O desinstalador preserva os dados de jogo por padrão. É possível restaurar a aparência nas configurações e remover os demais arquivos locais depois de fazer backup dos dados de jogo.

**Conexões.** O launcher consulta periodicamente o servidor Aurorion para obter a situação e a contagem de jogadores. Durante a preparação ou reparação, consulta os serviços necessários para baixar arquivos oficiais (incluindo Minecraft/Mojang, NeoForge, Eclipse Adoptium e Modrinth), cujos operadores podem receber o IP e informações normais da conexão. Links externos abrem no navegador padrão. O Minecraft Launcher, o jogo e o AutoModpack podem realizar conexões próprias. Não há serviço de telemetria do launcher para envio de diagnósticos ou imagens personalizadas nesta prévia; as atualizações automáticas também estão desabilitadas.

**Contas (0.6.0).** O login abre a Microsoft no navegador. Microsoft, Xbox e Minecraft processam autenticação, licença e perfil. O Aurorion exibe seu nome de jogador e fornece o token Minecraft ao jogo como argumento de processo. Quando disponível, o token de renovação é cifrado localmente pelo Windows em %APPDATA%/Aurorion/microsoft-session.bin até ser substituído ou removido. Use Configurações → Remover login local antes de desinstalar. Isso mantém o login do navegador.

**Contato.** Utilize as [Issues do GitHub](https://github.com/KouseDev/Aurorion/issues) para dúvidas sobre o launcher, sem enviar dados pessoais, credenciais ou logs não revisados em público.

**Alterações da versão 0.4.3.** Até oito fundos otimizados, a seleção ativa, preferências de tela e movimento são armazenados localmente. A medição de armazenamento lê os tamanhos de arquivos nas pastas privadas do Aurorion, sob demanda, sem enviar resultados. O botão de atualização manual de notícias consulta um pequeno feed textual em raw.githubusercontent.com; o GitHub pode receber o IP e metadados normais da requisição. Não há consultas de notícias em segundo plano nem nova telemetria.

**Alterações da versão 0.5.0.** A interface reorganiza os recursos existentes e armazena localmente a preferência de concorrência de downloads gerenciados. Não adiciona consultas em segundo plano nem coleta de dados.

**Alterações da versão 0.5.1.** A preparação do pacote MSIX não adiciona telemetria nem consultas do aplicativo. A Microsoft Store e o Partner Center são serviços separados com práticas de privacidade próprias.

**Alterações da versão 0.6.2.** O launcher pode renovar a sessão Microsoft salva silenciosamente ao abrir; o navegador só é aberto para o login interativo. Durante a inicialização do jogo, lê trechos limitados dos logs e relatórios locais para categorizar falhas. O diagnóstico próprio registra códigos de saída e categorias fixas, sem copiar o conteúdo bruto dos logs nem tokens. Não há envio de logs ou atualização automática.
