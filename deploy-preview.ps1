[CmdletBinding()]
param([switch]$Publicar, [switch]$ConfirmarProducaoMain)

$ErrorActionPreference = "Stop"
$targetBranch = "feature/control-theme"
$project = "meccartplace"
$wrangler = "wrangler@4.173.1"
Push-Location -LiteralPath $PSScriptRoot
$stage = $null
try {
    $branch = (git rev-parse --abbrev-ref HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $branch -ne $targetBranch) {
        throw "Deploy cancelado: branch esperada '$targetBranch', atual '$branch'."
    }
    $changes = git status --porcelain --untracked-files=no
    if ($LASTEXITCODE -ne 0 -or $changes) {
        throw "Revise e confirme as alterações rastreadas em um commit antes de preparar o deploy."
    }
    $revision = (git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $revision -notmatch '^[a-f0-9]{40}$') { throw "Commit inválido." }

    Write-Host "1/3 Testando commit $revision..." -ForegroundColor Cyan
    node --test tests\integration.test.js tests\facebook-one-click.test.mjs tests\stage-preview.test.mjs tests\erp-price-review.test.mjs tests\traffic-sources.test.mjs tests\review-publication.test.mjs tests\collector-health.test.mjs
    if ($LASTEXITCODE -ne 0) { throw "Testes falharam." }

    Write-Host "2/3 Preparando somente arquivos permitidos do commit..." -ForegroundColor Cyan
    $stage = Join-Path ([System.IO.Path]::GetTempPath()) ("meccartplace-preview-" + [Guid]::NewGuid().ToString("N"))
    node scripts\stage-preview.mjs $stage $revision
    if ($LASTEXITCODE -ne 0) { throw "O staging falhou." }
    if (-not $Publicar) {
        Write-Host "Validação concluída. Nada foi enviado. Use -Publicar após autorização explícita." -ForegroundColor Green
        return
    }

    if (-not $ConfirmarProducaoMain) {
        throw "Confira no Cloudflare que a branch de produção é main e builds automáticos do Preview não publicam a raiz; depois use -Publicar -ConfirmarProducaoMain."
    }

    # Push is intentionally separate: a Git-integrated Pages project may build on push.
    # The remote commit must be reviewed and pushed only after checking Preview build settings.
    $remote = git ls-remote --exit-code origin "refs/heads/$targetBranch"
    if ($LASTEXITCODE -ne 0 -or (($remote -split '\s+')[0] -ne $revision)) {
        throw "O commit remoto do Preview não corresponde ao commit validado. Não houve deploy."
    }
    # Wrangler's project list does not include production_branch. Check the latest
    # actual production deployment in addition to the explicit dashboard confirmation.
    $deploymentsJson = & npx.cmd --yes $wrangler pages deployment list --project-name $project --environment production --json
    if ($LASTEXITCODE -ne 0) { throw "Não foi possível verificar a produção (somente leitura)." }
    $deployments = $deploymentsJson | Out-String | ConvertFrom-Json
    $latestProduction = @($deployments | Where-Object { $_.Environment -eq 'Production' }) | Select-Object -First 1
    if (-not $latestProduction -or $latestProduction.Branch -ne 'main') {
        throw "O último deploy de produção não confirmou main. Deploy bloqueado."
    }

    Write-Host "3/3 Publicando apenas o Preview na branch $targetBranch..." -ForegroundColor Cyan
    Push-Location -LiteralPath $stage
    try {
        & npx.cmd --yes $wrangler pages deploy public --project-name $project --branch $targetBranch --commit-hash $revision --commit-dirty=false
        if ($LASTEXITCODE -ne 0) { throw "wrangler pages deploy falhou." }
    } finally { Pop-Location }
    Write-Host "Preview: https://feature-control-theme.meccartplace.pages.dev/admin (confirme o hash no Cloudflare)" -ForegroundColor Green
} finally {
    if ($stage -and (Test-Path -LiteralPath $stage)) { Remove-Item -LiteralPath $stage -Recurse -Force }
    Pop-Location
}
