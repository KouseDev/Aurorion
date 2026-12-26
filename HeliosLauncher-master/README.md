# Aurorion Launcher

Launcher de Minecraft para o servidor Aurorion, com interface cósmica em português.

- Minecraft 1.21.1 • NeoForge 21.1.250 • AutoModpack 5.0.0-rc.7 • Java 21
- Servidor: `sp-01.redhosting.com.br:25570`
- Site: https://aurorionstudios.cloud/ · Wiki: https://aurorionstudios.cloud/wiki · Eventos: https://aurorionstudios.cloud/eventos
- Discord: https://discord.gg/63VTffYqby

## Desenvolvimento

Use Node.js 22. No diretório deste projeto:

```bash
npm ci
npm start
npm test
```

O Electron precisa de um desktop gráfico para abrir a janela; no Codespaces use um ambiente gráfico apropriado ou clone para o Windows.

## Instalador Windows

Em uma máquina Windows x64 com Node.js 22:

```powershell
npm ci
npm run dist:win
```

O arquivo gerado fica em `dist/Aurorion-Launcher-setup-0.6.2.exe`. A build de prévia não possui assinatura digital; o caminho de assinatura verificada está preparado separadamente. Não há publicação automática nem mecanismo de atualização ativo. Veja [assinatura de código Windows](docs/WINDOWS-SIGNING.md).

## Como jogar na prévia 0.6.2 (Windows x64)

1. A sessão local é renovada silenciosamente ao abrir o launcher, quando disponível. Caso seja necessário, clique em Entrar com Microsoft ou em Jogar → Entrar e jogar. Para escolher outra conta, clique em Trocar de conta.
2. Conclua o login no navegador; se desistir, clique em Cancelar no launcher. O aplicativo verifica a licença e o perfil Java antes de preparar o jogo. Em Configurações, use Remover login local para apagar o acesso salvo.
3. Aguarde a preparação do Java 21, Minecraft e NeoForge. Confirme a impressão digital do AutoModpack com a administração do servidor e reinicie o jogo pelo Aurorion quando solicitado.

Ao jogar ou reparar, o Aurorion identifica o AutoModpack nos metadados dos JARs em %APPDATA%/Aurorion/game/mods. Uma cópia local identificada é preservada, mesmo renomeada. Use apenas mods de origem confiável para NeoForge 1.21.1. Se houver duas cópias, desative uma com a extensão .jar.disabled. Sem cópia reconhecida nem conflito, o launcher baixa a versão padrão com SHA-256.

Versão fixada: [AutoModpack 5.0.0-rc.7 no Modrinth](https://modrinth.com/mod/automodpack/version/5.0.0-rc.7) · [release upstream](https://github.com/Skidamek/AutoModpack/releases/tag/v5.0.0-rc.7). A versão oficial é distribuída sob LGPL-3.0-or-later; não armazenamos o JAR no repositório.

Documentação oficial: [Instalar NeoForge](https://docs.neoforged.net/user/docs/client/) · [Minecraft Launcher](https://www.minecraft.net/pt-br/download).

A verificação local lê o manifesto de versão NeoForge e verifica o arquivo AutoModpack, sem ler credenciais. Ela não garante a instalação completa do NeoForge, a seleção do perfil, a ausência de mods conflitantes com nomes alterados ou a compatibilidade com o servidor. A abertura do launcher pelo menu Iniciar depende de ele estar instalado e registrado no Windows. Caso não abra, inicie manualmente. A seleção do perfil no Minecraft Launcher e a entrada no Multiplayer continuam manuais; a criação do perfil é automática.

## Versão 0.6.2 — estabilidade e desempenho

- Acompanha a inicialização do Minecraft por até 60 segundos, ou até detectar uma tentativa de conexão e um breve intervalo sem encerramento. Não equivale à confirmação de entrada no servidor. Se o Minecraft fecha nesse período, a interface indica o código de saída e, quando identificável, uma categoria de falha.
- Os diagnósticos registram apenas etapas, códigos e categorias; os logs e relatórios originais permanecem na pasta do jogo. Se o jogo fechar após o período de acompanhamento e o launcher tiver sido encerrado, consulte `%APPDATA%/Aurorion/game/logs/latest.log`, `crash-reports` e possíveis `hs_err_pid*.log`. Remova dados pessoais e tokens antes de compartilhar.
- Verifica os arquivos gerados do NeoForge a cada preparação; arquivos incompatíveis com o baseline anterior são preservados em backups e o instalador oficial os restaura. Nenhum mod pessoal ou mundo é removido por essa rotina.
- Reduz gravações de manifestos e DLLs intactos, adapta a concorrência dos downloads à memória disponível e preserva configurações gráficas ajustadas no Minecraft após aplicar o preset (subsequentes alterações do preset voltam a aplicá-lo).
- Conserva o visual, o Client ID do projeto, a versão do jogo, a instalação isolada e as preferências existentes. Não adiciona dependências de runtime ou atualização automática. O instalador segue como prévia não assinada; medir RAM e testar a causa específica de encerramento em Windows continuam necessários.

## Versão 0.5.1 — preparação para Microsoft Store

O instalador EXE continua com o mesmo visual e funcionamento da 0.5.0. Um segundo fluxo de compilação gera um pacote MSIX x64 com o Windows SDK. A prévia MSIX usa uma identidade de desenvolvimento e não se destina à distribuição pública; a versão de envio exige a identidade real atribuída no Partner Center. O pacote não inclui credenciais nem exige atualização automática do aplicativo. Veja [Microsoft Store](docs/MICROSOFT-STORE.md). A aprovação da API Minecraft e os testes reais de login, modpack e desempenho continuam pendentes.

## Versão 0.5.0 — nova interface

O menu lateral reúne Início, Novidades, Aparência e Configurações. A página inicial mantém o fundo personalizável, o botão Jogar, a contagem real de jogadores e a comunidade. O conteúdo de eventos fica exclusivamente em **Novidades → Eventos**, acessível também pelo atalho da tela inicial. A RAM fica em **Configurações → Desempenho**. As demais abas organizam jogo, downloads, armazenamento e opções gerais. O controle de concorrência permite escolher automático ou de um a cinco downloads gerenciados simultâneos; não afeta o NeoForge, o AutoModpack nem o Minecraft Launcher oficial. Não há novas dependências de execução ou consultas de rede em segundo plano. Preferências e dados da versão anterior são mantidos. O modo direto e as atualizações automáticas continuam desativados, e o impacto de RAM ainda deve ser medido em uso real.

## Versão 0.4.3 — personalização e praticidade

- **Novidades** reúne o contexto da temporada e atalhos oficiais, com histórico de versões do launcher. O conteúdo local funciona offline; o botão Atualizar notícias busca, somente sob demanda, um JSON de até 16 KB mantido neste repositório. Não é um feed oficial automatizado de eventos, não carrega páginas/HTML ou imagens remotas e usa somente destinos previamente permitidos.
- O indicador de status mostra Online com o número de jogadores quando o servidor responde ao protocolo de status. Se não houver resposta, mostra Sem resposta (não prova que o servidor esteja offline). A consulta mantém o intervalo anterior de cinco minutos e é suspensa quando a janela está oculta.
- Em **Configurações → Personalizar**, salve até oito imagens estáticas com tamanho otimizado de até 3 MB cada; apenas uma é usada como fundo. Imagens anteriores são preservadas e migradas automaticamente. Escolha “Fundo padrão” para desativar a imagem sem apagá-la; use Remover selecionado para apagar uma imagem da galeria. Restaurar cores e fundo padrão mantém a galeria. A opção de reduzir movimento respeita também a preferência do sistema.
- Em **Configurações → Inicialização do Minecraft**, escolha a resolução de janela, modo janela/tela cheia e o fechamento do Aurorion após solicitar abertura do Minecraft Launcher oficial (não confirma que o jogo iniciou). A resolução afeta apenas o perfil Aurorion e poderá ser alterada no próprio Minecraft. No modo direto futuro, a resolução será enviada nos argumentos do jogo. Teste real do comportamento de janela ainda é necessário.
- **Armazenamento** mede somente pastas privadas de Java, Minecraft independente, mods, jogo e aparência. A medição é sob demanda, limitada em tempo/entradas e não segue links simbólicos/junções nem apaga arquivos. Tamanhos são aproximados e não incluem o Minecraft Launcher compartilhado; resultados parciais são sinalizados.

Nenhuma dependência de execução ou animação contínua foi adicionada. O modo direto e as atualizações automáticas continuam desabilitados. O impacto real na memória deve ser medido no Windows.

## Versão 0.4.2 — segurança e instalador

A interface continua a mesma, incluindo personalização. O instalador assistido usa o painel cósmico, logo Aurorion, idioma pt-BR e atalhos nativos. O desinstalador não apaga os dados do jogo por padrão.

A versão atualiza Electron, adm-zip e as ferramentas de compilação. A renderização é feita no build com template local e política CSP restritiva; o aplicativo instalado não depende de Helios Core, clientes antigos, módulos de atualização automática, EJS/TOML em runtime ou bibliotecas de autenticação legado. Os arquivos fonte antigos e os créditos permanecem no repositório. A consulta de jogadores usa o protocolo de status Java com resposta e tempo limitados. As origens e hashes dos downloads continuam validados; a extração de arquivos tem limites e verificações adicionais.

As auditorias de dependências de execução e de ferramentas de build são separadas. A CI falha em vulnerabilidades moderadas ou superiores de execução e em altas ou críticas do conjunto completo. A auditoria não certifica ausência de malware. A assinatura continua pendente de uma identidade validada por uma autoridade certificadora; o workflow manual de assinatura exige credenciais e Authenticode válido.

## Versão 0.4.1 — personalização

Em **Configurações → Personalizar**, escolha um fundo JPG, PNG ou WebP estático, ajuste o escurecimento e as cores dos botões e painéis. A importação aceita até 12 MB e 16 megapixels, redimensiona para no máximo 1920 × 1080 preservando proporções e gera uma cópia JPEG local por imagem (na versão 0.4.3, até oito fundos salvos). Não há upload, animações, dependências novas ou tarefas periódicas de aparência. As escolhas são salvas em %APPDATA%/Aurorion/appearance. Os arquivos originais selecionados não são modificados. Na 0.4.3, restaurar padrão mantém a galeria e seleciona o fundo original; remova imagens salvas individualmente.

### Verificação do instalador

O instalador de testes ainda não é assinado digitalmente. Isso pode provocar avisos de reputação do Windows; não conclua que uma detecção de malware é um falso positivo. Mantenha o antivírus ativado. A compilação publica um arquivo de SHA-256 ao lado do EXE; para comparar no PowerShell, execute `Get-FileHash .\Aurorion-Launcher-setup-0.6.2.exe -Algorithm SHA256` e confira o resultado com o arquivo .sha256. O hash verifica a integridade da cópia, não comprova ausência de malware ou identidade do editor.

Se houver bloqueio, consulte o Histórico de proteção em Segurança do Windows, anote o nome da detecção e o arquivo afetado, e solicite uma análise pelo [portal de envio de arquivos da Microsoft](https://www.microsoft.com/en-us/wdsi/filesubmission). Não crie exclusões nem desative a proteção. A assinatura digital e o processo de distribuição confiável continuam pendentes.

## Versão 0.4.0 — downloads, desempenho e reparação

A interface mantém o visual anterior e exibe apenas as mensagens essenciais de instalação, erros e ações disponíveis.

Em **Configurações**, escolha Leve, Equilibrado, Alto desempenho ou Personalizado. Os perfis ajustam RAM segundo a memória física e aplicam configurações gráficas ao diretório isolado do Aurorion. O limite de heap Java não é o consumo total do jogo. Configurações anteriores são preservadas no perfil Personalizado. Alterar a RAM manualmente seleciona Personalizado. A opção gráfica leve permite ajustar as opções no perfil personalizado; ao desativá-la, valores anteriores não são restaurados automaticamente. Teste com o modpack completo antes de declarar um mínimo de RAM.

Downloads gerenciados pelo Aurorion são escritos em disco, validados por tamanho e hash e retomados quando o servidor aceita HTTP Range. A tela informa progresso, velocidade e estimativa de tempo quando disponíveis. Ela não estima o total de downloads realizados internamente pelo instalador NeoForge ou pelo AutoModpack. Bibliotecas e recursos válidos são reutilizados, com concorrência limitada para reduzir pressão sobre o computador.

**Verificar e reparar** verifica a instalação independente, substitui arquivos oficiais danificados ou ausentes e guarda uma cópia de um JAR AutoModpack da versão esperada se estiver danificado. A operação não remove mundos, mods não gerenciados nem altera a instalação compartilhada do Minecraft Launcher oficial. O AutoModpack ainda é responsável pela sincronização dos mods do servidor. A primeira verificação pode precisar baixar vários GB.


Em **Configurações → Verificar e reparar**, teste a instalação independente: não requer a instalação do Minecraft Launcher. Ela usa %APPDATA%/Aurorion/minecraft para manifestos, bibliotecas, Minecraft, NeoForge e recursos oficiais; %APPDATA%/Aurorion/runtime para Java; %APPDATA%/Aurorion/game para mods, opções e servidor. O jogo isolado é compartilhado entre os modos, sem copiar credenciais da instalação oficial. Preparar pela primeira vez consome vários GB adicionais, e a reparação não inicia o jogo. O AutoModpack continua responsável pela sincronização real no servidor.

O botão **Diagnóstico** abre %APPDATA%/Aurorion/diagnostics.log com etapas e códigos de erro, sem senhas, tokens, comandos de execução ou respostas de autenticação. Para erros do jogo, consulte game/logs/latest.log e game/crash-reports, revisando informações pessoais antes de compartilhar.

### Login próprio na prévia

A implementação de autenticação usa navegador padrão, OAuth 2.0 Authorization Code + PKCE e callback de loopback, troca Xbox Live/XSTS/Minecraft, consulta de licença e perfil. O refresh token, quando disponível, é cifrado pelo Electron safeStorage no Windows. Nenhum token é enviado ao renderer. A opção de remover o login apaga a sessão local. A execução usa Java diretamente com RAM limitada e Quick Play no servidor; o launcher poderá fechar depois de confirmar a criação e sobrevida inicial do processo (não significa conexão ao servidor confirmada). O Minecraft precisa receber um token legítimo nos argumentos da aplicação, como em outros launchers.

Configuração do desenvolvedor (já habilitada nesta branch):
- Registrar aplicativo Microsoft Entra público de desktop que aceite contas Microsoft pessoais.
- Configurar URI de redirecionamento **http://localhost/aurorion** como aplicativo móvel/desktop, sem segredo de cliente. A porta é selecionada dinamicamente pela aplicação.
- Obter aprovação explícita de acesso às APIs de jogos Minecraft Java. Um Client ID por si só não é autorização. [Registro Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app) · [Processo de revisão Minecraft](https://help.minecraft.net/hc/en-us/articles/16254801392141-New-Java-Edition-Game-Service-API-Review-or-Application-Process).
- Após aprovação, configurar o Client ID público próprio no campo microsoftClientId e directLaunchEnabled como true em app/aurorion-config.json. Mantenha launchMode como official (interface isolada), distributionReady e autoUpdatesEnabled como false. Não use IDs de outros launchers.
- Testar autenticação real, licença, refresh, inicialização NeoForge, primeiro download AutoModpack e reinicialização, Quick Play e uso de memória real antes da distribuição.

Os testes locais usam somente dados artificiais; não confirmam login, inicialização efetiva do jogo, compatibilidade AutoModpack ou desempenho no PC do jogador. Não publique o modo direto como estável até esses testes.

## Créditos

Baseada em [Helios Launcher](https://github.com/dscalzi/HeliosLauncher), de Daniel D. Scalzi e colaboradores, sob a licença MIT. Consulte [LICENSE.txt](LICENSE.txt). A identidade visual foi fornecida para este projeto e seu mantenedor confirmou autorização para distribuição com o launcher. Consulte a seção de licenças do [README principal](../README.md); a licença MIT do código não concede automaticamente direitos sobre a marca e imagens.


[Política de privacidade](../PRIVACY.md) · [Política de assinatura](../CODE_SIGNING.md)
