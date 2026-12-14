$ErrorActionPreference = "Stop"
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne "feature/control-theme") {
  throw "Deploy cancelado: você está na branch '$branch' (esperado: 'feature/control-theme')."
}
Write-Host "1/3 Rodando testes de integração..." -ForegroundColor Cyan
node --test tests\integration.test.js
if ($LASTEXITCODE -ne 0) { throw "Testes falharam." }

Write-Host "2/3 Enviando para origin/feature/control-theme..." -ForegroundColor Cyan
git push origin feature/control-theme
if ($LASTEXITCODE -ne 0) { throw "git push falhou." }

Write-Host "3/3 Publicando no Preview (Cloudflare Pages)..." -ForegroundColor Cyan
npx wrangler pages deploy . --project-name meccartplace --branch preview
if ($LASTEXITCODE -ne 0) { throw "wrangler pages deploy falhou." }

Write-Host "Preview atualizado: https://preview.meccartplace.pages.dev/admin" -ForegroundColor Green
