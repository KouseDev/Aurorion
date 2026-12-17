# Assinatura de código Windows

A prévia é publicada como **não assinada**. O nome do produto e a imagem do instalador são recursos visuais, não uma identidade autenticada. Não altere a segurança do Windows e não use certificados autoassinados para a distribuição pública.

Para o Windows exibir um editor verificado com a marca AurorionStudio (ou Aurorion Studios), o responsável pela marca deve autorizar o uso e a autoridade certificadora deve validar a identidade/nome que aparece no certificado. Um desenvolvedor individual pode ter seu nome legal como editor em vez da marca. Um certificado real pode custar dinheiro; a autorização da Mojang/Entra é um procedimento separado e não fornece assinatura de código.

## Opção 1: certificado/software de assinatura autorizado pelo provedor

Em um computador Windows confiável com Node.js 22, o certificado deve ser de assinatura de código pública, emitido por uma autoridade certificadora confiável. Muitos certificados atuais usam token/HSM ou assinatura remota; siga as instruções do provedor e mantenha a chave privada protegida.

Se o provedor disponibiliza o certificado na store do Windows com acesso à chave de assinatura, use a impressão digital documentada pelo provedor:

```powershell
npm ci
npm run audit
npm test
$env:AURORION_EXPECTED_PUBLISHER = 'NOME VERIFICADO PELO EMISSOR'
npm run dist:win:signed -- "-c.win.signtoolOptions.certificateSha1=IMPRESSAO_DIGITAL_DO_CERTIFICADO"
.\scripts\verify-signatures.ps1
```

O build com `forceCodeSigning=true` falha se a assinatura não for realizada. O script verifica Authenticode válido, carimbo de tempo e nome exato tanto no instalador quanto no executável. Para assinatura em nuvem/token, configure o mecanismo apropriado do fornecedor antes de compilar; não exporte a chave se o fornecedor não permitir. Não invente ou configure um nome esperado diferente do emitido no certificado.

## Opção 2: workflow protegido para certificado exportável autorizado

O workflow está disponível na branch padrão para execução manual pelo painel do GitHub. O workflow manual `Build Windows (signed)` atende o caso de PFX/P12 que pode ser usado de modo autorizado no CI. Antes de usá-lo, configure um ambiente GitHub `windows-signing` com revisores e proteção da branch, e adicione nele os segredos `WIN_CSC_LINK` e `WIN_CSC_KEY_PASSWORD` (somente se o fornecedor permitir). Configure a variável do ambiente `AURORION_EXPECTED_PUBLISHER` com o nome validado. Não envie credenciais pelo chat ou commit. O workflow só é executado manualmente na branch de prévia conhecida, falha sem credenciais, verifica assinaturas e nunca promove automaticamente o instalador para distribuição.

Para tokens ou provedor em nuvem não exportáveis, use a opção 1 ou uma integração de CI específica do provedor. Microsoft Artifact Signing tem restrições geográficas para emissão Public Trust; confira a elegibilidade antes de contratar o serviço. Não há garantia de remover imediatamente alertas de reputação do SmartScreen.

- [Electron-builder: assinatura de código](https://www.electron.build/v26/docs/features/code-signing/)
- [Microsoft: reputação SmartScreen](https://learn.microsoft.com/pt-br/windows/apps/package-and-deploy/smartscreen-reputation)
- [Microsoft: requisitos de Artifact Signing](https://learn.microsoft.com/pt-br/azure/artifact-signing/quickstart)


A primeira solicitação ao programa da SignPath Foundation foi recusada devido à insuficiente visibilidade pública do projeto; é possível reaplicar futuramente. O workflow acima não é uma integração SignPath; não configure credenciais de outro provedor neste fluxo sem verificar a documentação e a autorização. Consulte a [política de assinatura](../../CODE_SIGNING.md).

## Opção 3: Microsoft Store (apenas o pacote MSIX)

A Store assina o pacote aprovado. O EXE independente continua sem assinatura. Consulte [preparação da Microsoft Store](MICROSOFT-STORE.md).
