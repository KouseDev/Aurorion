# Code signing policy / Política de assinatura de código

## Current status

Version 0.4.2 is an **unsigned testing preview**. An application for SignPath Foundation's open-source code-signing program has been submitted; approval and an active signing integration are **not yet confirmed**. No certificate provider or verified publisher identity is claimed.

## Proposed signing and release controls (required before enabling signing)

- Source and builds are hosted in the public [KouseDev/Aurorion repository](https://github.com/KouseDev/Aurorion). Release candidates must be traceable to reviewed commits and successful CI tests.
- The repository maintainer (GitHub account KouseDev) is responsible for release review and proposed signing approval. Actual signing roles and authorized account identities must be recorded when the service is configured; anyone with such access must have multifactor authentication enabled.
- Signing must be performed through the authorized provider, based on artifacts from the approved CI pipeline. A human authorized approver must check the commit, tests, artifact provenance, dependencies and requested release before authorizing the signing request. Publishing signed releases requires a separate explicit maintainer review.
- Limit build and signing permissions, protect release workflow/branch changes, isolate signing credentials in the provider or protected environment as applicable, and never store private keys, passwords or tokens in the repository.
- Fail closed if signing, the expected verified signer, timestamp or Authenticode checks fail. Publish the matching SHA-256 checksum together with the approved installer, and retain build/release records.
- If a release or credential is compromised, stop signing and distribution, investigate, notify the signing provider and users as appropriate, and revoke affected certificates if indicated by the provider.
- Keep Windows and antivirus protection enabled. An unsigned installer is not evidence of maliciousness, and a signature is not a guarantee of safety.

The current [manual Windows signing workflow](.github/workflows/build-windows-signed.yml) supports an authorized certificate only under a protected environment; it is not a SignPath integration. The SignPath-specific workflow, actual role assignments, certificate identity and the provider attribution on download pages will be completed only if and when approved.

## Resumo em português

A versão 0.4.2 ainda não possui assinatura e a solicitação à SignPath Foundation aguarda análise. Antes de ativar a assinatura, serão confirmados os responsáveis, MFA, controle das credenciais, aprovação humana, rastreabilidade das compilações e a identidade certificada. A assinatura e a publicação serão verificadas separadamente. A proteção do Windows deve permanecer ativada.

See also: [Privacy policy](PRIVACY.md) · [Windows signing setup](HeliosLauncher-master/docs/WINDOWS-SIGNING.md).
