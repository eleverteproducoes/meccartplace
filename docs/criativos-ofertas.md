# Criativos estáticos de ofertas no MECCARTPLACE Preview

O Windows gera as imagens localmente, sem IA paga, editor online ou SaaS de renderização. A transferência opcional usa o bucket privado do Preview já configurado para a Central de Aprovações. Se o Storage estiver indisponível, os PNGs ficam no computador.

## Rodar no Windows

Node 22+ e Microsoft Edge local. Reaproveite o Playwright instalado na mesma pasta do checkout/coletor quando disponível; caso contrário, no diretório do projeto:

```powershell
npm.cmd install --no-save --no-package-lock playwright-core@1.66.0
node scripts/gerar-criativos.js --help
```

Testar o login e as aprovações do Preview, sem enviar arquivos:

```powershell
node scripts/gerar-criativos.js --from-preview --env-file "$HOME\MayaWanLocal\.wan-preview.env" --image-host feature-control-theme.meccartplace.pages.dev
```

Acrescente `--sync` para registrar o par de imagens na Central de Aprovações. Não publica em nenhuma rede. O script usa `WAN_CAMPAIGN_SYNC_KEY` e `WAN_SUPABASE_PROJECT_URL` já configuradas no arquivo privado do Wan. Não inclua esses valores no Git nem nos argumentos.

Para gerar a partir de um JSON exportado, passe `--input .\ofertas.json`. Esse modo é local e não envia nem imprime o selo de menor preço. O JSON aceita `{"offers":[...]}` e usa `productId`, `offerRef`, `title`, `affiliateUrl`, `listingUrl`, `price` com `amount` em centavos inteiros, `currency: "BRL"`, `source: "official"` e `checkedAt` em milissegundos Unix. As cotações precisam estar dentro da janela de validade. Uma entrada hipotética não passa pela fila online.

### Fotos e saída

Use `--image-dir C:\...\fotos-autorizadas` com foto que você pode usar comercialmente, nomeada com o ID exato da variante no catálogo (`.png`, `.jpg`, `.jpeg` ou `.webp`). Não use o nome de um produto para adivinhar variantes. Uma imagem externa só é consultada se tiver sido liberada pelo Preview e seu host foi permitido explicitamente; o Edge não acessa a internet. Se a imagem estiver indisponível, o cartaz deixa isso visível e o lote segue.

Cada execução gera uma pasta por oferta/versão, com `-feed.png` (1080×1350), `-story.png` (1080×1920, também para Status), e `manifesto.json`. No Story, a margem útil é de 130 px em cima, 64 px nas laterais e 160 px embaixo. O CTA na peça é texto; adicione a figurinha de link no app de destino. A renderização é a 2× no Edge, sem fontes remotas.

### Rodar após a sincronização

O `sync-precos.ps1` do repositório oferece o modo explícito abaixo. Esse modo usa a chave da sincronização de preço já configurada normalmente e, na etapa de criativos, usa apenas as ofertas aprovadas pelo Preview. A coleta nunca equivale à aprovação.

```powershell
.\sync-precos.ps1 -Auto -GerarCriativos -CriativosEnv "$HOME\MayaWanLocal\.wan-preview.env"
```

O coletor pode habilitar a mesma etapa por `MECCART_CREATIVE_SYNC=1` e `MECCART_CREATIVE_ENV_FILE`, ou executar só o renderizador com `--from-preview --sync` numa tarefa separada. A opção fica desligada em instalações existentes até configuração explícita.

### Revisão e regras comerciais

- A fila é só no Preview. Em **Central de Aprovações → Pacotes**, revise Feed e Story do mesmo ID. Depois de aprovar a versão exata, abra **Sala de Publicação → Pacotes de Campanha** para baixar e enviar manualmente. O download revalida a prova e respeita as travas de campanha.
- O selo **Menor Preço 30d** compara o mesmo anúncio, variante, vendedor e condição de pagamento, com fonte oficial e cobertura dos 30 dias completos; não é uma afirmação de menor preço do mercado. Não aparece com histórico incompleto, feed, coleta web, prova vencida ou preços de lojas diferentes.
- O piloto atual não volta ao Mercado Livre. Enquanto a Shopee não fornecer a prova oficial necessária e sua integração não estiver validada, a lista de ofertas aptas fica vazia. É possível testar as duas imagens com os dados sintéticos do teste de navegador, sem subir nada.
- Não se grava PNG no D1. O Preview guarda metadados, e a mídia temporária permanece privada com o ciclo de limpeza existente.
