param(
  [string]$TargetUrl = "https://meccartplace.pages.dev",
  [string]$SyncKey = $env:MECCART_SYNC_KEY,
  [switch]$Auto
)

$ErrorActionPreference = "Stop"
if (-not $SyncKey) {
  $sec = Read-Host "Digite a SYNC_PRICE_KEY (ou defina $env:MECCART_SYNC_KEY)" -AsSecureString
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $SyncKey = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}
if (-not $SyncKey) { throw "SYNC_PRICE_KEY não informada." }

$headers = @{ "x-sync-key" = $SyncKey }
$base = $TargetUrl.TrimEnd("/")

Write-Host "1/3 Buscando produtos em $base/api/sync-prices..." -ForegroundColor Cyan
$res = Invoke-RestMethod -Uri "$base/api/sync-prices" -Headers $headers -Method Get -TimeoutSec 20
$products = $res.products
if (-not $products -or $products.Count -eq 0) {
  Write-Host "Nenhum produto visível retornado." -ForegroundColor Yellow
  exit 0
}

function Get-PriceCentsFromHtml([string]$html) {
  # 1. JSON-LD Offer price
  foreach ($m in [regex]::Matches($html, '<script[^>]*type=["'']application/ld\+json["''][^>]*>([\s\S]*?)</script>', 'IgnoreCase')) {
    try {
      $obj = $m.Groups[1].Value | ConvertFrom-Json -ErrorAction Stop
      $nodes = if ($obj -is [array]) { $obj } elseif ($obj.'@graph') { $obj.'@graph' } else { @($obj) }
      foreach ($n in $nodes) {
        if ($n.offers) {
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
  # 2. Meta tags (itemprop="price" / product:price:amount)
  $metaMatch = [regex]::Match($html, '<meta[^>]+(?:itemprop=["'']price["'']|property=["'']product:price:amount["''])[^>]+content=["''](\d{1,7}(?:\.\d{1,2})?)["'']', 'IgnoreCase')
  if ($metaMatch.Success) {
    return [int][Math]::Round([double]$metaMatch.Groups[1].Value * 100)
  }
  # 3. Mercado Livre andes-money-amount
  $mlMatch = [regex]::Match($html, 'andes-money-amount__fraction[^>]*>([\d\.]+)</span>(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})</span>)?', 'IgnoreCase')
  if ($mlMatch.Success) {
    $intPart = $mlMatch.Groups[1].Value -replace '\.', ''
    $centsPart = if ($mlMatch.Groups[2].Success) { $mlMatch.Groups[2].Value } else { "00" }
    return ([int]$intPart * 100) + [int]$centsPart
  }
  return 0
}

$browserHeaders = @{
  "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  "Accept" = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
  "Accept-Language" = "pt-BR,pt;q=0.9,en-US;q=0.8"
}

Write-Host "2/3 Coletando preços pelo IP residencial do Windows..." -ForegroundColor Cyan
$items = @()
foreach ($p in $products) {
  try {
    $resp = Invoke-WebRequest -Uri $p.link -Headers $browserHeaders -MaximumRedirection 5 -TimeoutSec 20 -UseBasicParsing
    $cents = Get-PriceCentsFromHtml $resp.Content
    if ($cents -gt 0) {
      $brl = ($cents / 100).ToString("C2", [System.Globalization.CultureInfo]::GetCultureInfo("pt-BR"))
      Write-Host "  OK  $($p.name) -> $brl" -ForegroundColor Green
      $items += @{ id = $p.id; link = $p.link; amount = $cents }
    } else {
      Write-Host "  --  $($p.name) -> preço não encontrado no HTML" -ForegroundColor Yellow
    }
  } catch {
    Write-Host "  ERR $($p.name) -> $($_.Exception.Message)" -ForegroundColor Red
  }
}

if ($items.Count -eq 0) {
  Write-Host "Nenhum preço coletado neste lote." -ForegroundColor Yellow
  exit 0
}

if (-not $Auto) {
  $confirm = Read-Host "`nEnviar $($items.Count) preço(s) para $base? (S/n)"
  if ($confirm -match '^[nN]') { exit 0 }
}

Write-Host "3/3 Sincronizando com $base/api/sync-prices..." -ForegroundColor Cyan
$payload = @{ items = $items } | ConvertTo-Json -Depth 4
$out = Invoke-RestMethod -Uri "$base/api/sync-prices" -Headers $headers -Method Post -ContentType "application/json" -Body $payload -TimeoutSec 20
Write-Host "Concluído! $($out.saved) produto(s) atualizado(s) no D1." -ForegroundColor Green
