[CmdletBinding()]
param(
    [switch]$Publicar,
    [switch]$ConfirmarPreview,
    [ValidateSet('feature/command-center','feature/multiagent-preview','feature/control-theme','feature/admin-obsidiana','release/jarvis-v3-preview-p8')]
    [string]$RamoFonte = 'feature/command-center',
    [string]$CommitEsperado,
    [string]$ProducaoDeploymentEsperado,
    [string]$PreviewDeploymentAnterior
)
$ErrorActionPreference = 'Stop'
# Jarvis P8 is a local candidate: neither credentials nor remote preflight may be used.
$localValidationOnly = $RamoFonte -ieq 'release/jarvis-v3-preview-p8'
if ($Publicar -and $localValidationOnly) {
    throw 'Jarvis P8 permite somente validacao local. Publicacao bloqueada ate autorizacao separada e preflight do schema Jarvis revisado.'
}
# The source ref holds the code; the deployment ref is always the existing Preview alias.
# This script never pushes any Git branch, never deploys main/Workers and never mutates D1.
$project = 'meccartplace'
$deployBranch = 'feature/control-theme'
$previewAlias = 'https://feature-control-theme.meccartplace.pages.dev'
$databaseId = '3a5da994-77d2-4e4c-a090-e8493abbbcc2'
$wrangler = 'wrangler@4.173.1'
$uuid = '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
if ($Publicar -and (-not $ConfirmarPreview -or $CommitEsperado -cnotmatch '^[a-f0-9]{40}$' -or
        $ProducaoDeploymentEsperado -notmatch $uuid -or $PreviewDeploymentAnterior -notmatch $uuid -or
        $ProducaoDeploymentEsperado -eq $PreviewDeploymentAnterior)) {
    throw 'Publicar exige confirmacao exclusiva do Preview, SHA completo e IDs aprovados da producao canonica e do Preview anterior.'
}

$stage = $null
$tempRoot = $null
Push-Location -LiteralPath $PSScriptRoot
try {
    function Assert-SourceHead([string]$expected) {
        $branch = (git branch --show-current).Trim()
        if ($LASTEXITCODE -ne 0 -or $branch -cne $RamoFonte) { throw "Ramo fonte esperado '$RamoFonte'. Sem deploy." }
        $head = (git rev-parse HEAD).Trim()
        if ($LASTEXITCODE -ne 0 -or $head -cne $expected) { throw 'SHA local mudou. Sem deploy.' }
        # Tests must run against the exact same tracked revision that is staged.
        $changes = git status --porcelain --untracked-files=all
        if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Revise alteracoes rastreadas e arquivos nao rastreados. Sem deploy.' }
    }
    function Assert-RemoteSource([string]$expected) {
        $remote = (git remote get-url origin).Trim()
        if ($LASTEXITCODE -ne 0 -or $remote -notin @('https://github.com/eleverteproducoes/meccartplace.git','https://github.com/eleverteproducoes/meccartplace','git@github.com:eleverteproducoes/meccartplace.git')) {
            throw 'Repositorio remoto origin divergente. Sem deploy.'
        }
        # This is a read-only check; source ref must already have been pushed separately.
        $lines = @(git ls-remote --exit-code origin "refs/heads/$RamoFonte")
        if ($LASTEXITCODE -ne 0 -or $lines.Count -ne 1) { throw 'Ramo fonte remoto nao confirmado. Sem deploy.' }
        $fields = $lines[0] -split '\s+'
        if ($fields.Count -ne 2 -or $fields[0] -cne $expected -or $fields[1] -cne "refs/heads/$RamoFonte") {
            throw 'SHA remoto do ramo fonte diferente do autorizado. Sem deploy.'
        }
    }
    $revision = (git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0 -or $revision -cnotmatch '^[a-f0-9]{40}$') { throw 'SHA invalido.' }
    Assert-SourceHead $revision
    if ($CommitEsperado -and $CommitEsperado -cne $revision) { throw 'SHA local diferente do autorizado.' }

    Write-Host "1/3 Testes locais de $revision..."
    $testPaths = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -File -Filter '*.test.mjs' | ForEach-Object { $_.FullName })
    node --test tests\integration.test.js @testPaths
    if ($LASTEXITCODE -ne 0) { throw 'Testes falharam.' }
    Assert-SourceHead $revision

    Write-Host '2/3 Staging isolado do Preview (somente blobs Git revisados)...'
    $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
    $stage = Join-Path $tempRoot ('meccartplace-preview-' + [Guid]::NewGuid().ToString('N'))
    $artifactJson = node scripts\stage-preview.mjs $stage $revision $RamoFonte
    if ($LASTEXITCODE -ne 0) { throw 'Staging falhou.' }
    $artifact = $artifactJson | Out-String | ConvertFrom-Json
    if ($artifact.localValidationOnly -ne $localValidationOnly -or
        $artifact.commit -cne $revision -or $artifact.sourceBranch -cne $RamoFonte -or
        $artifact.project -cne $project -or $artifact.deployBranch -cne $deployBranch -or
        $artifact.alias -cne $previewAlias -or $artifact.databaseId -cne $databaseId) {
        throw 'Artefato de staging diverge do Preview autorizado.'
    }
    Write-Host ("Staging verificado: {0} arquivos publicos. Fonte: {1}. Destino: {2}." -f $artifact.publicFiles,$RamoFonte,$previewAlias)
    if (-not $Publicar) {
        Write-Host 'Validacao local concluida. Nenhum remoto, banco ou deploy acionado.' -ForegroundColor Green
        return
    }

    if ($env:CLOUDFLARE_ACCOUNT_ID -notmatch '^[a-f0-9]{32}$' -or [string]::IsNullOrWhiteSpace($env:MECCARTPLACE_PREFLIGHT_TOKEN)) {
        throw 'Preflight remoto exige CLOUDFLARE_ACCOUNT_ID e MECCARTPLACE_PREFLIGHT_TOKEN (Pages Read, D1 Read, Workers Scripts Read). Sem deploy.'
    }
    if ($env:CLOUDFLARE_API_TOKEN -and $env:CLOUDFLARE_API_TOKEN -ceq $env:MECCARTPLACE_PREFLIGHT_TOKEN) {
        throw 'Credencial de leitura deve ser separada da credencial Wrangler de deploy.'
    }
    # Complete remote checks while still in the source checkout; no configuration mutation.
    Assert-RemoteSource $revision
    Write-Host "Preflight D1/Worker somente leitura: aguardar janela de 20 min sem cron ativo (implantacao controlada)."
    $pre = node scripts\preflight-preview.mjs pre $revision $RamoFonte $ProducaoDeploymentEsperado $PreviewDeploymentAnterior
    if ($LASTEXITCODE -ne 0) { throw 'Preflight nao confirmado. Sem deploy.' }
    $preflight = $pre | Out-String | ConvertFrom-Json
    if ($preflight.ok -ne $true -or $preflight.authorizedCommit -cne $revision -or $preflight.deployBranch -cne $deployBranch -or
        $preflight.production.id -ne $ProducaoDeploymentEsperado -or $preflight.current.id -ne $PreviewDeploymentAnterior -or
        $preflight.rolloutReady -ne $true -or $preflight.schema.through -cne "016" -or
        $preflight.schema.fingerprint -cnotmatch "^[a-f0-9]{64}$" -or
        $preflight.worker.databaseId -ne $databaseId -or $preflight.worker.name -cne "meccartplace-automation-preview" -or
        $preflight.worker.scheduledOnly -ne $true -or $preflight.worker.cronCount -ne 0 -or
        $preflight.quiet.verified -ne $true -or $preflight.quiet.observedMs -lt 1199000 -or $preflight.quiet.activeLocks -ne 0) {
        throw 'Preflight divergente. Sem deploy.'
    }
    Assert-SourceHead $revision
    Assert-RemoteSource $revision # Recheck after the quiet interval, before deployment.
    if ([Math]::Abs([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [long]$preflight.quiet.checkedAt) -gt 120000) {
        throw "Evidencia preflight expirou. Revalide; sem deploy."
    }

    Write-Host "3/3 Publicando exclusivamente Pages/$deployBranch, SHA $revision, alias $previewAlias..."
    Push-Location -LiteralPath $stage
    $readToken = $env:MECCARTPLACE_PREFLIGHT_TOKEN
    try {
        Remove-Item Env:MECCARTPLACE_PREFLIGHT_TOKEN
        # Separate authenticated Wrangler session/credential, never the preflight read token.
        # The staged wrangler.toml has ONLY env.preview + the exact Preview D1 UUID.
        & npx.cmd --yes $wrangler pages deploy public --project-name $project --branch $deployBranch --commit-hash $revision --commit-dirty=false
        if ($LASTEXITCODE -ne 0) { throw 'Status de deploy nao confirmado. Consulte a Cloudflare antes de qualquer nova tentativa.' }
    } finally {
        $env:MECCARTPLACE_PREFLIGHT_TOKEN = $readToken
        Remove-Variable readToken
        Pop-Location
    }

    $post = node scripts\preflight-preview.mjs post $revision $RamoFonte $ProducaoDeploymentEsperado $PreviewDeploymentAnterior
    if ($LASTEXITCODE -ne 0) { throw 'Execucao de deploy retornou, mas novo alias nao confirmado. Confira a Cloudflare; nao repita o deploy.' }
    $postflight = $post | Out-String | ConvertFrom-Json
    if ($postflight.ok -ne $true -or $postflight.current.commit -cne $revision -or
        $postflight.production.id -ne $preflight.production.id -or $postflight.production.commit -cne $preflight.production.commit -or
        $postflight.current.id -eq $PreviewDeploymentAnterior -or $postflight.current.alias -cne $previewAlias -or
        $postflight.rolloutReady -ne $true -or $postflight.schema.fingerprint -cne $preflight.schema.fingerprint -or
        $postflight.worker.deploymentId -ne $preflight.worker.deploymentId -or $postflight.worker.versionId -ne $preflight.worker.versionId -or
        $postflight.worker.cronCount -ne 0 -or $postflight.quiet.verified -ne $true -or
        $postflight.quiet.activeLocks -ne 0 -or $postflight.quiet.lastHeartbeat -ne $preflight.quiet.lastHeartbeat) {
        throw 'Identidade apos deploy divergente; nao repita. Confira a Cloudflare.'
    }
    Write-Host ("Preview confirmado: {0} | deployment {1} | SHA {2}" -f $previewAlias,$postflight.current.id,$revision) -ForegroundColor Green
    Write-Host 'Producao canonica preservada. Verifique tambem as rotas de fumaca e o painel antes de usar.'
} finally {
    if ($stage -and (Test-Path -LiteralPath $stage)) {
        $resolved = (Resolve-Path -LiteralPath $stage).Path
        $root = $tempRoot.TrimEnd('\','/') + [System.IO.Path]::DirectorySeparatorChar
        if (!$resolved.StartsWith($root,[System.StringComparison]::OrdinalIgnoreCase) -or
            [System.IO.Path]::GetFileName($resolved) -notmatch '^meccartplace-preview-[a-f0-9]{32}$') {
            throw 'Staging fora da pasta temporaria esperada; limpeza bloqueada.'
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
    Pop-Location
}
