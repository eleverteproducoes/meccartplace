# Chaves de acesso no aplicativo do painel

Disponível somente no host canônico do Preview. Em **Aplicativo do painel → Digital e chave de acesso**, entre com a senha, confirme-a no formulário e toque em **Cadastrar chave de acesso**. O sistema do dispositivo escolhe digital, rosto ou PIN. O provedor de chaves pode sincronizar a chave; o painel não recebe biometria nem chave privada. O cadastro é opcional e o login por senha permanece disponível.

**Revogar** exclui a chave do painel e invalida as sessões abertas com ela. Se a chave aparecer no gerenciador do aparelho, também pode ser removida por lá. Uma troca de `ADMIN_PASSWORD` invalida sessões e chaves associadas ao valor anterior; cadastre de novo no próximo acesso.

O D1 de Preview cria duas tabelas isoladas quando um administrador usa o recurso, sem alteração nas tabelas existentes. Um desafio expira em três minutos, é vinculado ao navegador por cookie e consumido no D1 uma única vez. A verificação exige origem/RP ID exatos e confirmação do usuário. Cadastro requer sessão válida e confirmação da senha. As credenciais guardam chave pública, identificadores, contador e datas; nunca guardam senha ou biometria.

O verificador ES module em `lib/vendor/` é um bundle local a partir de SimpleWebAuthn (sem CDN em produção). Para reconstruir: `npm ci --prefix tools/webauthn-vendor` e `npm run build --prefix tools/webauthn-vendor`. Teste integrado de navegador: Node 22+, SQLite embutido e Playwright com Chromium; `node tests/admin-passkeys.browser.mjs`. O teste usa a implementação real de WebAuthn com autenticador de plataforma virtual.
