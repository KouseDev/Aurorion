# Login Microsoft — Aurorion 0.6.2

O registro de desktop público deve aceitar contas Microsoft pessoais e ter o retorno http://localhost/aurorion com porta dinâmica. O Client ID público configurado em app/aurorion-config.json deve corresponder ao aprovado. Não crie nem distribua um segredo de cliente.

Teste no Windows com Entrar com Microsoft, Jogar, Trocar de conta e Remover login local. Confira renovação após reiniciar, cancelamento, licença e perfil, sincronização do AutoModpack e conexão ao servidor. Não compartilhe códigos, tokens ou URLs de retorno. A CI usa respostas artificiais.

O mantenedor confirmou o funcionamento do login, AutoModpack e conexão ao servidor na 0.6.1. Na 0.6.2, a renovação local pode ocorrer ao abrir o launcher, sem navegador, e o login interativo pode ser cancelado. Repita os testes reais antes da distribuição.
