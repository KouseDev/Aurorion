# Aurorion Launcher

Launcher de Minecraft para o servidor Aurorion, com interface cósmica em português.

- Minecraft 1.21.1 • NeoForge 21.1.250 • Java 21
- Servidor: `sp-01.redhosting.com.br:25570`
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

O arquivo gerado fica em `dist/Aurorion-Launcher-setup-0.1.0.exe`. Nesta fase não há assinatura digital, publicação automática nem mecanismo de atualização ativo.

## Como jogar (modo auxiliar)

O Aurorion não solicita senha ou token e não requer Client ID Microsoft neste modo. O login e a execução são feitos no Minecraft Launcher oficial. A partir da tela inicial, selecione **Preparar e jogar**.

1. Abra o Minecraft Launcher oficial, entre com sua conta de Minecraft Java Edition e inicie a versão 1.21.1 uma vez. Feche o jogo e o launcher.
2. Use o botão **Baixar instalador** do Aurorion para obter o NeoForge 21.1.250 no repositório oficial. Execute o instalador com Java 21 e escolha instalar o cliente.
3. Nas Instalações do Minecraft Launcher, crie um perfil chamado Aurorion, selecione a versão NeoForge 21.1.250 e configure o diretório de jogo indicado pelo painel (no Windows, `%APPDATA%\Aurorion\game`).
4. Inicie o perfil e coloque os mods/configurações de cliente do servidor na pasta de jogo. O botão **Abrir pasta de mods** cria e abre a pasta correspondente.
5. Abra o Minecraft Launcher pelo botão, escolha Aurorion e jogue. Copie o IP para a lista de servidores do Minecraft.

Documentação oficial: [Instalar NeoForge](https://docs.neoforged.net/user/docs/client/) · [Minecraft Launcher](https://www.minecraft.net/pt-br/download).

A verificação local lê somente o manifesto de versão NeoForge, não arquivos de contas. Ela confirma a presença da descrição da versão, não a instalação completa, a seleção do perfil, os mods ou a compatibilidade com o servidor. A abertura do launcher pelo menu Iniciar depende de ele estar instalado e registrado no Windows. Caso não abra, inicie manualmente. A configuração do perfil e a entrada no servidor são manuais.

## Estado da integração

O arquivo `app/aurorion-config.json` contém o perfil-alvo do servidor e `launchMode: "official"`. A autenticação direta e a inicialização independente permanecem desativadas. Para retomá-las, será necessário registrar um Client ID próprio, implementar e validar o carregador NeoForge e revisar a segurança da arquitetura Electron, OAuth e armazenamento de tokens. Não defina `distributionReady` como true sem uma implementação completa. Não há atualização automática nem download de mods.

## Créditos

Baseada em [Helios Launcher](https://github.com/dscalzi/HeliosLauncher), de Daniel D. Scalzi e colaboradores, sob a licença MIT. Consulte [LICENSE.txt](LICENSE.txt). A identidade visual do Aurorion foi fornecida/criada para este projeto.
