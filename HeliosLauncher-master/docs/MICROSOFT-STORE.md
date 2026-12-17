# Microsoft Store — preparação 0.5.1

A distribuição em MSIX é separada do instalador NSIS EXE. O pacote não é uma aprovação da loja nem da API de Minecraft. Não distribua o MSIX de desenvolvimento como instalador público; ele usa uma identidade diferente da identidade que será fornecida pelo Partner Center. O EXE continua não assinado.

## Cadastro e identidade

1. Abra https://storedeveloper.microsoft.com/ e faça login com a própria conta Microsoft. Selecione o programa Windows e Xbox. Use conta individual para distribuição pessoal não empresarial, ou conta de empresa somente se representar uma entidade registrada e autorizada. O cadastro nesse fluxo é gratuito; a Microsoft fará a verificação de identidade. Não envie documentos, senhas ou códigos de MFA pelo chat.
2. No [Partner Center](https://partner.microsoft.com/dashboard), em Apps e jogos, clique em Novo produto e selecione MSIX ou PWA. Reserve Aurorion Launcher (se disponível e autorizado).
3. Abra Gerenciamento do produto → Identidade do produto. Copie Package/Identity/Name, Package/Identity/Publisher, Package/Properties/PublisherDisplayName e o nome reservado. Esses valores do manifesto são públicos, não segredos; use exatamente os atribuídos no portal. Não envie Client Secret, credenciais, documentos ou chaves.
4. No GitHub, Actions → Build MSIX (Partner Center submission) → Run workflow, branch main, informe esses quatro valores. O workflow gera um MSIX x64 não assinado para avaliação no portal, sem publicar. Baixe o pacote e checksum após sucesso.
5. A publicação exige revisão da Microsoft. Prepare a descrição fiel do launcher comunitário, capturas de tela, política de privacidade e declarações de capacidades. Aguarde autorização da API para habilitar/testar login direto; teste a instalação, sincronização do AutoModpack e comportamento do Minecraft antes de solicitar certificação. Verifique as políticas aplicáveis ao jogo, downloads de componentes e uso das marcas. A autorização concedida para uso da arte deve ser registrada; não apresente o app como produto oficial da Mojang ou da equipe do servidor sem autorização específica.

## Empacotamento

Windows x64, Node 22 e Windows SDK 10.0.19041 ou superior. O script usa MakeAppx.exe com validação habilitada; empacota os binários release do Electron sem duplicar o instalador tradicional. Os logotipos são gerados do ícone existente, sem novas dependências. O MSIX usa Win32 em medium integrity, capacidade runFullTrust, sem elevação. A compatibilidade com o Minecraft Launcher e arquivos compartilhados em AppData deve ser testada no sistema real. A identidade de desenvolvimento nunca é usada no workflow de envio. O número de versão do pacote segue (major+1).minor.patch.0: a versão 0.5.1 do launcher corresponde a 1.5.1.0 no MSIX, pois a Store não aceita major zero. Atualizações posteriores seguem a mesma regra.

Compilação local de desenvolvimento: npm ci; npm run dist:msix. A saída fica em dist/store/Aurorion-Launcher-msix-development-0.5.1-x64.msix. Não instale em um PC de usuário final; os testes em CI podem assinar uma cópia com certificado temporário, apenas no ambiente isolado, sem distribuir a cópia assinada. Para a identidade da Store, use o workflow manual. O pacote da Store deve ser assinado pela Microsoft na certificação; o fluxo não fornece um certificado para o EXE independente.

## Fontes oficiais

- https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account
- https://learn.microsoft.com/en-us/windows/apps/publish/view-app-identity-details
- https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist
- https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
- https://learn.microsoft.com/en-us/windows/apps/publish/store-policies
