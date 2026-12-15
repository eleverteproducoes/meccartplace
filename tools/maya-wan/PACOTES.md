# Pacotes de Campanha a partir do Wan local

O sincronizador roda no Windows, não usa Higgsfield, não publica e não envia
os originais do Wan. O Preview só pode receber os três arquivos completos.
Requisitos: **Node.js 22+**, **FFmpeg** com libx264 e drawtext, e o MP4 local
do Wan. No Windows o texto usa Arial instalada; outra fonte TTF pode ser
indicada com WAN_FONT_PATH.

## 1. Preparar os arquivos somente no PC

Salve um manifesto JSON numa pasta local, por exemplo:

    {
      "productId": "redmi-buds-6-play",
      "title": "Redmi Buds 6 Play",
      "wanVideo": "C:\\Users\\SeuUsuario\\MayaWanLocal\\ComfyUI_windows_portable\\ComfyUI\\output\\MECCARTPLACE\\redmi-fundo-wan_00001_.mp4"
    }

O vídeo pode ser relativo à pasta do manifesto. Para usar automaticamente o
último redmi-fundo-wan*.mp4, omita wanVideo e configure WAN_OUTPUT_DIR. Para
outros produtos, informe o arquivo explicitamente. Para usar uma foto local
no Feed, indique feedImage (JPEG/PNG) e feedImageAuthorized: true **somente
se houver autorização de uso para aquele produto**. Sem a foto, a capa é um
quadro do cenário local com as sobreposições; não inventa uma imagem do produto.

    node .\scripts\wan-campaign-sync.mjs --manifest=C:\caminho\pacote.json

A pasta pacotes-wan é criada ao lado do manifesto. Em cada versão ficam
feed.jpg, reel.mp4, story.mp4 e package.json. O fundo é reenquadrado a 9:16,
com tipografia local, chamada editorial e aviso de afiliado. Os vídeos de
9 e 6 segundos saem sem áudio, em H.264/YUV420p, 720×1280, faststart e
CRF 26 (recompressão automática quando necessário). Teto: 6 MB por vídeo e
1 MB para a capa. Nenhum preço, desconto ou selo de loja é escrito no vídeo:
esses dados vêm da evidência da oferta no painel.

## 2. Enviar explicitamente para o Preview

No Windows, guarde a configuração num arquivo privado **fora do repositório**:

    MECCARTPLACE_PREVIEW_URL=https://feature-control-theme.meccartplace.pages.dev
    WAN_CAMPAIGN_SYNC_KEY=<chave dedicada de sincronização do Preview>
    WAN_OUTPUT_DIR=C:\caminho\output\MECCARTPLACE
    FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe

FFMPEG_PATH é opcional se ffmpeg estiver no PATH. WAN_SUPABASE_PROJECT_URL
é opcional para fixar o domínio exato do Storage; jamais coloque a chave
secreta Supabase neste PC. Não coloque senha ou token no manifesto.

    node .\scripts\wan-campaign-sync.mjs --manifest=C:\caminho\pacote.json --env=C:\privado\wan.env --sync

O script consulta a oferta exata pela chave dedicada, reconstrói caso
necessário com título e link aprovados, confirma os arquivos localmente,
reserva o lote, carrega só pelas URLs assinadas e pede o registro final.
Com --sync ausente nada sai do PC. Com uma chave ausente, oferta não
elegível ou integração indisponível, o material permanece no disco; um
pacote local não é comprovante de registro. A chave de sincronização nunca
vai para o Storage. O original do Wan não é alterado em nenhuma fase.

Se o lote começou a ser enviado e interrompeu, retome usando a mesma pasta
**gerada com oferta verificada**:

    node .\scripts\wan-campaign-sync.mjs --resume=C:\caminho\pacotes-wan\wan-IDENTIFICADOR --env=C:\privado\wan.env --sync

Uma mídia editada depois de gerada precisa de novo pacote. Se a oferta mudou
no Preview, volte a consultar a oferta; não reaproveite preço ou vínculo
vencido só para terminar a transferência. Aprove ou rejeite em
Central de Aprovações → Pacotes. Não há chamada de publicação no script.
