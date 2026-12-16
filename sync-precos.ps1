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
if (-not $SyncKey) {
  $sec = Read-Host "Digite a SYNC_PRICE_KEY" -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $SyncKey = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}
if (-not $SyncKey) { throw "SYNC_PRICE_KEY não informada." }

$headers = @{ "x-sync-key" = $SyncKey; "x-price-sync-mode" = $(if ($Auto) { "automatic" } else { "manual" }) }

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


Write-Host "1/3 Buscando produtos em $base/api/sync-prices..." -ForegroundColor Cyan
$res = Invoke-RestMethod -Uri "$base/api/sync-prices" -Headers $headers -Method Get -MaximumRedirection 0 -TimeoutSec 20
if ($res.paused) {
  Write-Host "Verificação automática de preços pausada no painel." -ForegroundColor Yellow
  Invoke-CriativosAprovados
  exit 0
}
$products = $res.products
if (-not $products -or $products.Count -eq 0) {
  Write-Host "Nenhum produto visível retornado." -ForegroundColor Yellow
  Invoke-CriativosAprovados
  exit 0
}

function Get-PriceCentsFromHtml([string]$html, [string]$productName) {
  $tokens = ($productName -split '\s+' | Where-Object { $_.Length -ge 4 -and $_ -notmatch '^(para|energia|parfum|agua|100ml|20w)$' })
  $kw = if ($tokens.Count -ge 2) { [regex]::Escape($tokens[1]) } elseif ($tokens.Count -eq 1) { [regex]::Escape($tokens[0]) } else { '' }

  # 1. Card do Perfil Social ML (poly-card com palavra-chave + poly-price__current)
  if ($kw) {
    $socialMatch = [regex]::Match($html, "poly-card[\s\S]{0,1800}?$kw[\s\S]{0,1800}?poly-price__current[\s\S]{0,600}?andes-money-amount__fraction[^>]*>([\d\.]+)</span>(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})</span>)?", 'IgnoreCase')
    if ($socialMatch.Success) {
      $intPart = $socialMatch.Groups[1].Value -replace '\.', ''
      $centsPart = if ($socialMatch.Groups[2].Success) { $socialMatch.Groups[2].Value } else { "00" }
      return ([int]$intPart * 100) + [int]$centsPart
    }
  }

  # 2. Página direta de produto (PDP) do Mercado Livre
  $pdpMatch = [regex]::Match($html, 'ui-pdp-price__second-line[\s\S]{0,800}?andes-money-amount__fraction[^>]*>([\d\.]+)</span>(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})</span>)?', 'IgnoreCase')
  if ($pdpMatch.Success) {
    $intPart = $pdpMatch.Groups[1].Value -replace '\.', ''
    $centsPart = if ($pdpMatch.Groups[2].Success) { $pdpMatch.Groups[2].Value } else { "00" }
    return ([int]$intPart * 100) + [int]$centsPart
  }

  # 3. JSON-LD Offer price (apenas se houver 1 Product compatível)
  foreach ($m in [regex]::Matches($html, '<script[^>]*type=["'']application/ld\+json["''][^>]*>([\s\S]*?)</script>', 'IgnoreCase')) {
    try {
      $obj = $m.Groups[1].Value | ConvertFrom-Json -ErrorAction Stop
      $nodes = if ($obj -is [array]) { $obj } elseif ($obj.'@graph') { $obj.'@graph' } else { @($obj) }
      foreach ($n in $nodes) {
        if ($n.name -and $kw -and $n.name -match $kw -and $n.offers) {
          $offers = if ($n.offers -is [array]) { $n.offers } else { @($n.offers) }
          foreach ($o in $offers) {
            if ($o.price -and "$($o.price)" -match '^\d{1,7}(\.\d{1,2})?$') {
              return [int][Math]::Round([double]$o.price * 100)
            }
          }
        }
      }
    } catch {}
  }
  return 0
}

$browserHeaders = @{
  "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  "Accept" = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
  "Accept-Language" = "pt-BR,pt;q=0.9,en-US;q=0.8"
}

Write-Host "2/3 Coletando preços reais pelo IP residencial do Windows..." -ForegroundColor Cyan
$items = @()
foreach ($p in $products) {
  try {
    $resp = Invoke-WebRequest -Uri $p.link -Headers $browserHeaders -MaximumRedirection 5 -TimeoutSec 20 -UseBasicParsing
    $cents = Get-PriceCentsFromHtml $resp.Content $p.name
    if ($cents -gt 0) {
      $brl = ($cents / 100).ToString("C2", [System.Globalization.CultureInfo]::GetCultureInfo("pt-BR"))
      Write-Host "  OK  $($p.name) -> $brl" -ForegroundColor Green
      $items += @{ id = $p.id; link = $p.link; amount = $cents }
    } else {
      Write-Host "  --  $($p.name) -> preço não encontrado" -ForegroundColor Yellow
    }
  } catch {
    Write-Host "  ERR $($p.name) -> $($_.Exception.Message)" -ForegroundColor Red
  }
}

if ($items.Count -eq 0) {
  Write-Host "Nenhum preço coletado neste lote." -ForegroundColor Yellow
  Invoke-CriativosAprovados
  exit 0
}

if (-not $Auto) {
  $confirm = Read-Host "`nEnviar $($items.Count) preço(s) para $base? (S/n)"
  if ($confirm -match '^[nN]') { exit 0 }
}

Write-Host "3/3 Sincronizando com $base/api/sync-prices..." -ForegroundColor Cyan
$payload = @{ items = $items } | ConvertTo-Json -Depth 4
$out = Invoke-RestMethod -Uri "$base/api/sync-prices" -Headers $headers -Method Post -MaximumRedirection 0 -ContentType "application/json" -Body $payload -TimeoutSec 20
Write-Host "Concluído! $($out.saved) produto(s) atualizado(s) no D1." -ForegroundColor Green

Invoke-CriativosAprovados
