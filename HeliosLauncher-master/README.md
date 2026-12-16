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

O arquivo gerado fica em `dist/Aurorion-Launcher-setup-0.1.3.exe`. Nesta fase não há assinatura digital, publicação automática nem mecanismo de atualização ativo.

## Como jogar (modo auxiliar)

O Aurorion não solicita senha ou token e não requer Client ID Microsoft neste modo. O login e a execução são feitos no Minecraft Launcher oficial. A partir da tela inicial, selecione **Preparar e jogar**.

1. Abra o Minecraft Launcher oficial, entre com sua conta de Minecraft Java Edition e inicie a versão 1.21.1 uma vez. Feche o jogo e o launcher.
2. Use o botão **Baixar instalador** do Aurorion para obter o NeoForge 21.1.250 no repositório oficial. Execute o instalador com Java 21 e escolha instalar o cliente.
3. Nas Instalações do Minecraft Launcher, crie um perfil chamado Aurorion, selecione a versão NeoForge 21.1.250 e configure o diretório de jogo indicado pelo painel (no Windows, `%APPDATA%\Aurorion\game`).
4. Clique em **Instalar AutoModpack** ou **Instalar mod e abrir launcher**. O Aurorion instala apenas o AutoModpack 5.0.0-rc.7 no diretório isolado `mods`, a partir da versão oficial. O tamanho e o SHA-256 são conferidos antes de salvar.
5. Selecione o perfil Aurorion e inicie o jogo. Clique em Multiplayer e selecione Aurorion. O botão de preparação inclui a entrada no arquivo servers.dat do perfil isolado, preservando uma cópia de segurança da lista anterior. Se não for possível adicionar, use Copiar endereço no painel. O AutoModpack irá oferecer a sincronização dos arquivos disponibilizados pelo servidor, quando ele estiver configurado para isso. Confirme a impressão digital do certificado com a administração do servidor se solicitado; não pule essa verificação. Após baixar o pacote, reinicie o jogo e reconecte.

A instalação do AutoModpack não substitui arquivos existentes nem remove mods. Se houver outra versão com nome de AutoModpack ou o JAR existente estiver inválido, mova-o para um backup antes de tentar novamente. Para a primeira sincronização, prefira um perfil isolado e vazio. Em caso de falha de rede, o botão **Download manual** abre a página da versão correta. O download manual também será validado pelo launcher ao usar novamente o botão de preparação.

Versão fixada: [AutoModpack 5.0.0-rc.7 no Modrinth](https://modrinth.com/mod/automodpack/version/5.0.0-rc.7) · [release upstream](https://github.com/Skidamek/AutoModpack/releases/tag/v5.0.0-rc.7). A versão oficial é distribuída sob LGPL-3.0-or-later; não armazenamos o JAR no repositório.

Documentação oficial: [Instalar NeoForge](https://docs.neoforged.net/user/docs/client/) · [Minecraft Launcher](https://www.minecraft.net/pt-br/download).

A verificação local lê o manifesto de versão NeoForge e verifica o arquivo AutoModpack, sem ler credenciais. Ela não garante a instalação completa do NeoForge, a seleção do perfil, a ausência de mods conflitantes com nomes alterados ou a compatibilidade com o servidor. A abertura do launcher pelo menu Iniciar depende de ele estar instalado e registrado no Windows. Caso não abra, inicie manualmente. A configuração do perfil e a seleção do servidor no Multiplayer ainda são manuais.

## Estado da integração

O arquivo `app/aurorion-config.json` contém o perfil-alvo do servidor e `launchMode: "official"`. A autenticação direta e a inicialização independente permanecem desativadas. Para retomá-las, será necessário registrar um Client ID próprio, implementar e validar o carregador NeoForge e revisar a segurança da arquitetura Electron, OAuth e armazenamento de tokens. Não defina `distributionReady` como true sem uma implementação completa. Não há mecanismo de atualização automática do launcher nem distribuição própria do modpack. Apenas o AutoModpack é instalado pelo launcher; os outros mods são sincronizados dentro do jogo pelo AutoModpack, conforme a configuração do servidor.

## Créditos

Baseada em [Helios Launcher](https://github.com/dscalzi/HeliosLauncher), de Daniel D. Scalzi e colaboradores, sob a licença MIT. Consulte [LICENSE.txt](LICENSE.txt). A identidade visual do Aurorion foi fornecida/criada para este projeto.
