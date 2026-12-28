[CmdletBinding()]
param(
    [switch]$Publicar,
    [switch]$ValidarCandidata,
    [switch]$ConfirmarPortaoB,
    [switch]$ConfirmarBackupMigrations,
    [string]$CommitEsperado,
    [string]$DeploymentAnterior
)
$ErrorActionPreference = 'Stop'
$project = 'meccartplace'
$database = 'meccartplace-traffic'
$databaseId = 'c9d90dd4-8bcb-4a92-b1e6-c168991863c7'
$targetBranch = if ($ValidarCandidata) { 'release/production-c4' } else { 'main' }
$wrangler = 'wrangler@4.173.1'
if ($Publicar -and $ValidarCandidata) { throw 'Candidata local: publicar proibido.' }
$stage = $null
Push-Location -LiteralPath $PSScriptRoot
try {
    $branch = (git branch --show-current).Trim()
    if ($LASTEXITCODE -ne 0 -or $branch -ne $targetBranch) {
        throw "Branch esperada '$targetBranch'; atual '$branch'. Sem deploy."
    }
    if ($Publicar -and (-not $ConfirmarPortaoB -or -not $ConfirmarBackupMigrations -or $CommitEsperado -notmatch '^[a-f0-9]{40}$' -or $DeploymentAnterior -notmatch '^[a-f0-9-]{36}$')) {
        throw 'Publicar exige Portao B aprovado, backup/migrations, hash completo e ID do ultimo deploy.'
    }
    $changes = git status --porcelain --untracked-files=no
    if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Revise as alteracoes rastreadas e faça commit local antes do staging.' }
    $revision = (git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $revision -notmatch '^[a-f0-9]{40}$') { throw 'Commit invalido.' }
    if ($Publicar -and $revision -ne $CommitEsperado) { throw 'Commit local diferente do autorizado.' }

    Write-Host "1/3 Testes locais em $revision..."
    $testPaths = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -File -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
    node --test tests\integration.test.js @testPaths
    if ($LASTEXITCODE -ne 0) { throw 'Testes falharam.' }

    Write-Host '2/3 Staging isolado dos blobs da revisao...'
    $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
    $stage = Join-Path $tempRoot ('meccartplace-production-' + [Guid]::NewGuid().ToString('N'))
    if ($ValidarCandidata) {
        node scripts\stage-production.mjs $stage $revision --candidate
    } else {
        node scripts\stage-production.mjs $stage $revision
    }
    if ($LASTEXITCODE -ne 0) { throw 'Staging falhou.' }

    if (-not $Publicar) {
        Write-Host 'Validacao local concluida. Nada foi enviado; nenhum banco consultado.' -ForegroundColor Green
        return
    }

    # All remote checks below are read-only. This script never pushes, merges, migrates or changes Worker.
    # Require a temporary token with Pages Read and D1 Read, not stored in the repository.
    # Wrangler's own login may be used for the later explicit Pages deployment.
    if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[a-fA-F0-9]{32}$' -or [string]::IsNullOrWhiteSpace($env:MECCARTPLACE_PREFLIGHT_TOKEN)) {
        throw 'Preflight remoto exige CLOUDFLARE_ACCOUNT_ID e MECCARTPLACE_PREFLIGHT_TOKEN (Pages Read + D1 Read). Sem deploy.'
    }
    $api = 'https://api.cloudflare.com/client/v4/accounts/' + $env:CLOUDFLARE_ACCOUNT_ID
    $headers = @{ Authorization = 'Bearer ' + $env:MECCARTPLACE_PREFLIGHT_TOKEN }
    try {
        $remoteProject = Invoke-RestMethod -Method Get -Uri "$api/pages/projects/$project" -Headers $headers -TimeoutSec 20
        $remoteDatabase = Invoke-RestMethod -Method Get -Uri "$api/d1/database/$databaseId" -Headers $headers -TimeoutSec 20
    } catch { throw 'Nao foi possivel confirmar projeto e banco reais no preflight Cloudflare. Sem deploy.' }
    if (-not $remoteProject.success -or -not $remoteDatabase.success) { throw 'Preflight Cloudflare nao confirmado.' }
    $cloud = $remoteProject.result
    if ($cloud.name -ne $project -or $cloud.production_branch -ne 'main' -or
        $cloud.source.config.production_deployments_enabled -isnot [bool] -or $cloud.source.config.production_deployments_enabled -ne $false -or
        $cloud.source.config.preview_deployment_setting -ne 'none' -or
        $cloud.build_config.destination_dir -notin @('public','./public') -or
        $cloud.deployment_configs.production.d1_databases.TRAFFIC_DB.id -ne $databaseId -or
        $remoteDatabase.result.uuid -ne $databaseId -or $remoteDatabase.result.name -ne $database) {
        throw 'Preflight divergente: producao/main, builds automaticos, public ou TRAFFIC_DB. Sem deploy.'
    }

    # Verify exact approved remote main, without pushing or fetching.
    $remote = git ls-remote --exit-code origin 'refs/heads/main'
    if ($LASTEXITCODE -ne 0 -or (($remote -split '\s+')[0] -ne $revision)) {
        throw 'main remota nao corresponde ao commit validado. Sem deploy.'
    }
    # Check the old deployment is still the rollback target we approved.
    $deploymentsJson = & npx.cmd --yes $wrangler pages deployment list --project-name $project --environment production --json
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao confirmar deploy anterior.' }
    $deployments = $deploymentsJson | Out-String | ConvertFrom-Json
    $latest = @($deployments | Where-Object { $_.Environment -eq 'Production' }) | Select-Object -First 1
    if (-not $latest -or $latest.Branch -ne 'main' -or $latest.Id -ne $DeploymentAnterior) {
        throw 'Deploy de rollback mudou ou nao foi confirmado. Sem deploy.'
    }
    Write-Host "3/3 Publicando somente Pages/main no banco $database..."
    Push-Location -LiteralPath $stage
    try {
        & npx.cmd --yes $wrangler pages deploy public --project-name $project --branch main --commit-hash $revision --commit-dirty=false
        if ($LASTEXITCODE -ne 0) { throw 'Pages deploy falhou.' }
    } finally { Pop-Location }
    Write-Host 'Confira o hash, ambiente e rotas no Cloudflare. Execute o checklist de fumaca.' -ForegroundColor Green
} finally {
    if ($stage -and (Test-Path -LiteralPath $stage)) {
        $resolved = (Resolve-Path -LiteralPath $stage).Path
        $root = $tempRoot.TrimEnd('\','/') + [System.IO.Path]::DirectorySeparatorChar
        if (!$resolved.StartsWith($root,[System.StringComparison]::OrdinalIgnoreCase) -or
            [System.IO.Path]::GetFileName($resolved) -notmatch '^meccartplace-production-[a-f0-9]{32}$') {
            throw 'Staging fora da pasta temporaria esperada; limpeza bloqueada.'
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
    Pop-Location
}
