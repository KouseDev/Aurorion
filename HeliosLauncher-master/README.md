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

## Estado da integração

Esta é uma versão inicial de desenvolvimento. A configuração do servidor está em `app/aurorion-config.json`; o launcher não usa mais a distribuição remota de demonstração do Helios. É possível explorar a interface sem login. A consulta de jogadores utiliza o endereço configurado.

- **Microsoft:** registre um aplicativo próprio e obtenha aprovação para Minecraft seguindo [a documentação da base](docs/MicrosoftAuth.md). Somente o identificador público de aplicativo (`microsoftClientId`) deve ser configurado; nunca inclua senhas, tokens ou segredos no repositório.
- **NeoForge:** Helios Core 2.3 não possui suporte nativo ao tipo NeoForge. É necessário implementar/testar o fluxo de instalação e o manifesto de inicialização de 21.1.250 com um cliente real. O botão Jogar não inicia o jogo até esse trabalho estar completo; não marque `distributionReady` como true antes de implementar e validar o carregador. Os mods do servidor serão gerenciados manualmente nesta etapa.
- **Segurança:** a arquitetura legada do Electron mantém integração Node no renderer; antes de distribuir publicamente, revisar isolamento de contexto, fluxo OAuth, armazenamento de tokens e dependências.

## Créditos

Baseada em [Helios Launcher](https://github.com/dscalzi/HeliosLauncher), de Daniel D. Scalzi e colaboradores, sob a licença MIT. Consulte [LICENSE.txt](LICENSE.txt). A identidade visual do Aurorion foi fornecida/criada para este projeto.
