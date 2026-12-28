param(
  [string]$TargetUrl = "https://feature-control-theme.meccartplace.pages.dev",
  [string]$SyncKey = $env:MECCART_SYNC_KEY,
  [switch]$Auto,
  [switch]$GerarCriativos,
  [string]$CriativosEnv = $env:MECCART_CREATIVE_ENV_FILE,
  [string]$CriativosFotos = $env:MECCART_CREATIVE_IMAGE_DIR
)

$ErrorActionPreference = "Stop"
$preview = "https://feature-control-theme.meccartplace.pages.dev"
$base = $TargetUrl.TrimEnd("/")
if ($base -cne $preview) { throw "O coletor de testes aceita somente: $preview" }
if (-not $SyncKey -and $Auto) { throw "MECCART_SYNC_KEY não configurada para execução automática." }
if (-not $SyncKey) {
  $sec = Read-Host "Digite a SYNC_PRICE_KEY" -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $SyncKey = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) } finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
if (-not $SyncKey) { throw "SYNC_PRICE_KEY não informada." }


# Opcional: consulta aprovações, nunca usa a coleta de preço como prova de aprovação.
# A chave da campanha é lida por Node do ambiente privado, não da linha de comando.
function Invoke-CriativosAprovados {
  if (-not $GerarCriativos -and $env:MECCART_CREATIVE_SYNC -ne "1") { return }
  $renderer = Join-Path $PSScriptRoot "scripts/gerar-criativos.js"
  if (-not (Test-Path -LiteralPath $renderer)) { Write-Warning "Renderizador de criativos não localizado."; return }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Warning "Node não localizado; coleta preservada."; return }
  $renderArgs = @($renderer, "--from-preview", "--sync", "--image-host", "feature-control-theme.meccartplace.pages.dev", "--out", (Join-Path $PSScriptRoot "criativos-renderizados"))
  if ($CriativosEnv) { $renderArgs += @("--env-file", $CriativosEnv) }
  if ($CriativosFotos) { $renderArgs += @("--image-dir", $CriativosFotos) }
  & node @renderArgs
  if ($LASTEXITCODE -ne 0) { Write-Warning "O gerador não terminou. A coleta e os arquivos locais foram preservados." }
}


# Uma única implementação do coletor para Windows e Termux.
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node 22+ não encontrado." }
$collector = Join-Path $PSScriptRoot "sync-precos.mjs"
$oldKey = $env:MECCART_SYNC_KEY
try {
  $env:MECCART_SYNC_KEY = $SyncKey
  $collectorArgs = @($collector, "--url=$base")
  if ($Auto) { $collectorArgs += "--auto" }
  & node @collectorArgs
  $result = $LASTEXITCODE
} finally {
  $env:MECCART_SYNC_KEY = $oldKey
}
if ($result -ne 0) { throw "Coleta não confirmada; confira as mensagens (código $result)." }
Invoke-CriativosAprovados
