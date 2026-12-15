# Maya Wan Local · Windows / NVIDIA RTX 2060 Super

O kit gera só um fundo animado silencioso para o Reel do Redmi: cidade noturna vista por uma janela de ônibus. Ele não envia descrição de produto, fotos, links ou dados da loja a nenhum serviço. Não usa conta, API paga, crédito, extensão extra nem servidor na internet. Só o primeiro download dos modelos exige internet.

## Primeiro uso

1. Reserve cerca de **30 GB livres** num disco local. Os três pesos somam **18,15 GB**; o ComfyUI Portable ocupa espaço adicional. A memória de vídeo da RTX 2060 Super é **8 GB**. O ComfyUI pode usar RAM do PC como apoio, então feche jogos e aplicativos pesados antes do primeiro teste.
2. Baixe e extraia o [ComfyUI Portable para Windows](https://docs.comfy.org/installation/comfyui_portable_windows). Use a edição **NVIDIA para RTX** (não Comfy Cloud). A pasta extraída precisa conter as duas pastas `ComfyUI` e `python_embeded`.
3. Extraia este ZIP. Abra **Iniciar-Maya-Wan.cmd** e cole o caminho da pasta do ComfyUI Portable. Confirme com **S** para conferir a GPU, obter os pesos oficiais ausentes e iniciar o render. Os downloads podem ser retomados e são verificados por SHA-256; arquivos já validados são reaproveitados. Não use o ZIP sem extrair.
4. A primeira execução pode ser demorada. Quando terminar, a pasta `ComfyUI\output\MECCARTPLACE` abrirá com o novo arquivo `redmi-fundo-wan_….mp4`.
5. Abra o [Estúdio da Maya no Preview](https://feature-control-theme.meccartplace.pages.dev/admin/criativos?produto=redmi-buds-6-play#ficha-criativa) → **Cenário de IA + acabamento da Maya** → **Importar fundo MP4/WebM**. Confira o fundo antes de exportar. O editor sobrepõe marca, texto, aviso e foto somente se houver autorização válida. Nada é publicado automaticamente.

## Se aparecer erro

- **CUDA não disponível:** confirme que baixou o ComfyUI Portable para **GPU NVIDIA**; confira o driver da NVIDIA. Não tente baixar 18 GB se a checagem da GPU falhar.
- **Memória insuficiente:** feche os aplicativos que usam GPU, depois abra **Modo-seguro.cmd**. Ele usa menos quadros e menor resolução. Não é necessário baixar os pesos de novo.
- **Falha ou arquivo ausente:** procure `maya-wan.log` junto da pasta `ComfyUI`. Envie a mensagem de erro (não envie senhas, tokens ou links privados).
- **Vídeo acima de 12 MB:** use o modo seguro antes de importar, pois o Preview limita o tamanho do fundo.

O servidor de inferência é temporário: somente `127.0.0.1:8189`. Não abra portas no roteador e não instale componentes extras para este piloto. O launcher encerra o processo que iniciou ao terminar.

Referências: [Wan 2.2 no ComfyUI oficial](https://docs.comfy.org/tutorials/video/wan/wan2_2) · [Pesos Wan 2.2 TI2V 5B, Apache 2.0](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B) · [Empacotamento dos pesos pelo ComfyUI](https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged).
