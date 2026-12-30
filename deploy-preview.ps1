[CmdletBinding()]
param(
    [switch]$Publicar,
    [switch]$ConfirmarPreview,
    [switch]$ConfirmarJarvisOff,
    [switch]$ConfirmarJarvisEncerramento,
    [string]$JarvisTarefaEsperada,
    [string]$JarvisReciboEsperado,
    [string]$JarvisPrazoEsperado,
    [ValidateSet('feature/command-center','feature/multiagent-preview','feature/control-theme','feature/admin-obsidiana','release/jarvis-v3-preview-p8','release/jarvis-v3-preview-p10a1')]
    [string]$RamoFonte = 'feature/command-center',
    [string]$CommitEsperado,
    [string]$ProducaoDeploymentEsperado,
    [string]$PreviewDeploymentAnterior,
    [string]$ProducaoCommitEsperado,
    [string]$PreviewCommitAnterior
)
$ErrorActionPreference = 'Stop'
# Jarvis sources remain local-validation artifacts. Both publication and
# cleanup need explicit OFF authorization, never legacy branch authorization.
$jarvisSources = @('release/jarvis-v3-preview-p8','release/jarvis-v3-preview-p10a1')
$localValidationOnly = $RamoFonte -iin $jarvisSources
$canonicalJarvis = $RamoFonte -cin $jarvisSources
$pilotSource = $RamoFonte -ceq 'release/jarvis-v3-preview-p10a1'
if ($ConfirmarJarvisOff -and (-not $Publicar -or -not $canonicalJarvis)) {
    throw 'ConfirmarJarvisOff exige Publicar e o ramo Jarvis canonico exato. Sem deploy.'
}
if ($Publicar -and $localValidationOnly -and (-not $ConfirmarJarvisOff -or -not $canonicalJarvis)) {
    throw 'Jarvis P8 permite somente validacao local sem permissao OFF separada. Sem deploy.'
}
if ($Publicar -and $localValidationOnly -and ($ProducaoCommitEsperado -cnotmatch '^[a-f0-9]{40}$' -or
        $PreviewCommitAnterior -cnotmatch '^[a-f0-9]{40}$')) {
    throw 'Jarvis OFF exige SHAs completos aprovados da producao canonica e do Preview anterior. Sem deploy.'
}
if (-not $localValidationOnly -and ($ProducaoCommitEsperado -or $PreviewCommitAnterior)) {
    throw 'SHAs anteriores adicionais pertencem somente ao gate Jarvis OFF. Sem deploy.'
}
# The source ref holds the code; the deployment ref is always the existing Preview alias.
# This script never pushes any Git branch, never deploys main/Workers and never mutates D1.
$project = 'meccartplace'
$deployBranch = 'feature/control-theme'
$previewAlias = 'https://feature-control-theme.meccartplace.pages.dev'
$databaseId = '3a5da994-77d2-4e4c-a090-e8493abbbcc2'
$wrangler = 'wrangler@4.173.1'
$uuid = '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
$cleanupGate = [bool]$ConfirmarJarvisEncerramento
if ($cleanupGate -or $PSBoundParameters.ContainsKey('JarvisTarefaEsperada') -or $PSBoundParameters.ContainsKey('JarvisReciboEsperado') -or $PSBoundParameters.ContainsKey('JarvisPrazoEsperado')) {
    if (-not $cleanupGate -or -not $pilotSource -or -not $Publicar -or -not $ConfirmarJarvisOff -or
        $JarvisTarefaEsperada.Length -ne 36 -or $JarvisTarefaEsperada -cnotmatch $uuid -or
        $JarvisReciboEsperado.Length -ne 64 -or $JarvisReciboEsperado -cnotmatch '^[a-f0-9]{64}$' -or
        $JarvisPrazoEsperado.Length -ne 13 -or $JarvisPrazoEsperado -cnotmatch '^[1-9][0-9]{12}$' -or
        [long]$JarvisPrazoEsperado -gt [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) {
        throw 'Encerramento Jarvis exige autorizacao OFF exclusiva, UUID, fingerprint e prazo expirado exatos. Sem deploy.'
    }
}
if ($Publicar -and (-not $ConfirmarPreview -or $CommitEsperado -cnotmatch '^[a-f0-9]{40}$' -or
        $ProducaoDeploymentEsperado -notmatch $uuid -or $PreviewDeploymentAnterior -notmatch $uuid -or
        $ProducaoDeploymentEsperado -eq $PreviewDeploymentAnterior)) {
    throw 'Publicar exige confirmacao exclusiva do Preview, SHA completo e IDs aprovados da producao canonica e do Preview anterior.'
}

if ($pilotSource -and ($CommitEsperado.Length -ne 40 -or $CommitEsperado -cnotmatch '^[a-f0-9]{40}$')) {
    throw 'Jarvis P10A exige SHA completo e exato para staging. Sem deploy.'
}
if ($pilotSource -and $Publicar -and ($ProducaoCommitEsperado.Length -ne 40 -or $PreviewCommitAnterior.Length -ne 40 -or
        ($PreviewCommitAnterior -ceq $CommitEsperado -and -not $cleanupGate) -or $ProducaoDeploymentEsperado.Length -ne 36 -or $PreviewDeploymentAnterior.Length -ne 36)) {
    throw 'Jarvis P10A exige SHAs e IDs anteriores exatos. Sem deploy.'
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
    if ($artifact.localValidationOnly -isnot [bool] -or $artifact.localValidationOnly -ne $localValidationOnly -or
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

    # Do not let Jarvis code ride an older source branch through its legacy gate.
    $jarvisPaths = @('functions/admin/jarvis','functions/api/jarvis','lib/jarvis-tasks.js','lib/jarvis-http.js','lib/jarvis-policy.js')
    if (-not $localValidationOnly -and @($jarvisPaths | Where-Object { Test-Path -LiteralPath (Join-Path $stage $_) }).Count -gt 0) {
        throw 'Codigo Jarvis no artefato de ramo legado. Sem deploy.'
    }
    function Test-ExactZero($value) {
        return ($value -is [int] -or $value -is [long]) -and $value -eq 0
    }
    function Test-ExactOne($value) {
        return ($value -is [int] -or $value -is [long]) -and $value -eq 1
    }
    function Assert-PilotHistory($jarvis) {
        if (-not $pilotSource) { return }
        if (-not $jarvis.PSObject.Properties['history']) {
            throw 'Prova historica Jarvis P10A ausente. Sem deploy.'
        }
        if ($cleanupGate) {
            $h = $jarvis.history
            if (-not (Test-ExactOne $jarvis.queueRows) -or -not $h -or
                @($h.PSObject.Properties).Count -ne 5 -or
                $h.taskId -isnot [string] -or $h.completionFingerprint -isnot [string] -or $h.expiresAt -isnot [string] -or $h.status -isnot [string] -or
                $h.taskId -cne $JarvisTarefaEsperada -or $h.completionFingerprint -cne $JarvisReciboEsperado -or $h.expiresAt -cne $JarvisPrazoEsperado -or
                $h.status -cne 'concluido' -or $h.rowFingerprint -isnot [string] -or
                $h.rowFingerprint.Length -ne 64 -or $h.rowFingerprint -cnotmatch '^[a-f0-9]{64}$') {
                throw 'Recibo Jarvis J02 divergente no encerramento. Sem deploy.'
            }
        } elseif (-not (Test-ExactZero $jarvis.queueRows) -or $null -ne $jarvis.history) {
            throw 'Gate OFF inicial exige fila vazia. Sem deploy.'
        }
    }
    function Assert-JarvisOffProof($proof,[string]$phase) {
        if (-not $localValidationOnly) { return }
        if ($proof.ok -isnot [bool] -or -not $proof.ok -or
            $proof.rolloutReady -isnot [bool] -or -not $proof.rolloutReady -or
            $proof.phase -cne $phase -or $proof.project -cne $project -or
            $proof.sourceBranch -cne $RamoFonte -or $proof.authorizedCommit -cne $revision -or
            $proof.deployBranch -cne $deployBranch -or $proof.current.alias -cne $previewAlias -or
            $proof.databaseId -cne $databaseId -or $proof.previousPreview -cne $PreviewDeploymentAnterior -or
            $proof.production.id -cne $ProducaoDeploymentEsperado -or $proof.production.commit -cne $ProducaoCommitEsperado -or
            $proof.schema.through -cne '016+jarvis_tasks' -or $proof.schema.fingerprint -cnotmatch '^[a-f0-9]{64}$' -or
            $proof.schema.jarvis.migrationSha256 -cne 'bb84ffde530b9ce1289326c16917ef2f39bf34b003284390e02c9f55372b5c6e' -or
            ($proof.schema.jarvis.columns -isnot [int] -and $proof.schema.jarvis.columns -isnot [long]) -or
            $proof.schema.jarvis.columns -ne 19 -or
            ($proof.schema.jarvis.explicitIndexes -isnot [int] -and $proof.schema.jarvis.explicitIndexes -isnot [long]) -or
            $proof.schema.jarvis.explicitIndexes -ne 3 -or
            (-not $pilotSource -and -not (Test-ExactZero $proof.jarvis.queueRows)) -or
            $proof.worker.databaseId -cne $databaseId -or $proof.worker.name -cne 'meccartplace-automation-preview' -or
            $proof.worker.deploymentId -cnotmatch $uuid -or $proof.worker.versionId -cnotmatch $uuid -or
            $proof.worker.scheduledOnly -isnot [bool] -or -not $proof.worker.scheduledOnly -or
            -not (Test-ExactZero $proof.worker.cronCount) -or
            $proof.quiet.verified -isnot [bool] -or -not $proof.quiet.verified -or
            -not (Test-ExactZero $proof.quiet.activeLocks)) {
            throw 'Prova Jarvis OFF divergente (schema/identidade/fila/Worker). Sem autorizacao.'
        }
        Assert-PilotHistory $proof.jarvis
        $metas = @($proof.jarvis.project,$proof.jarvis.deployed)
        for ($m=0; $m -lt $metas.Count; $m++) {
            $metadata = $metas[$m]
            $expiredAlias = $pilotSource -and $cleanupGate -and $phase -ceq 'pre' -and $m -eq 1 -and $metadata.flag -ceq 'EXPIRED_PILOT'
            if ($metadata.flag -isnot [string] -or (-not $expiredAlias -and $metadata.flag -cne 'OFF') -or $metadata.enabled -isnot [string] -or $metadata.enabled -cnotin @('0','absent') -or
                $metadata.localDev -isnot [string] -or $metadata.localDev -cnotin @('0','absent')) {
                throw 'Jarvis OFF nao comprovado no projeto e deployment. Sem autorizacao.'
            }
            if ($pilotSource) {
                if (@($metadata.PSObject.Properties).Count -ne 7 -or $metadata.pilotRestricted -isnot [string] -or
                        $metadata.pilotTaskId -isnot [string] -or $metadata.pilotExpiresAt -isnot [string] -or $metadata.token -isnot [string]) {
                    throw 'Metadados P10A incompletos. Sem deploy.'
                }
                if ($expiredAlias) {
                    if ($metadata.pilotRestricted -cne '1' -or $metadata.pilotTaskId -cne $JarvisTarefaEsperada -or
                            $metadata.pilotExpiresAt -cne $JarvisPrazoEsperado -or $metadata.token -cnotin @('sealed','absent')) {
                        throw 'Janela anterior Jarvis divergente. Sem deploy.'
                    }
                } elseif ($metadata.pilotRestricted -cnotin @('0','absent') -or $metadata.pilotTaskId -cne 'absent' -or
                        $metadata.pilotExpiresAt -cne 'absent' -or $metadata.token -cne 'absent') {
                    throw 'Janela ou credencial Jarvis piloto nao comprovada OFF. Sem deploy.'
                }
            }
        }
        if ($pilotSource -and $phase -ceq 'pre' -and $proof.current.commit -ceq $revision -and
                ($proof.jarvis.deployed.flag -cne 'EXPIRED_PILOT' -or -not $cleanupGate)) {
            throw 'SHA ja presente no alias OFF. Nao repita deploy.'
        }
        if ($phase -ceq 'pre' -and ($proof.current.id -cne $PreviewDeploymentAnterior -or $proof.current.commit -cne $PreviewCommitAnterior -or
            ($proof.quiet.observedMs -isnot [int] -and $proof.quiet.observedMs -isnot [long]) -or $proof.quiet.observedMs -lt 1199000)) {
            throw 'Identidade anterior ou janela quieta Jarvis nao confirmada. Sem deploy.'
        }
        if ($phase -ceq 'post' -and ($proof.current.id -cnotmatch $uuid -or $proof.current.id -ceq $PreviewDeploymentAnterior -or
            $proof.current.commit -cne $revision)) {
            throw 'Identidade posterior Jarvis nao confirmada. Nao repita o deploy.'
        }
        if (($proof.quiet.checkedAt -isnot [int] -and $proof.quiet.checkedAt -isnot [long]) -or
            ($proof.quiet.lastHeartbeat -isnot [int] -and $proof.quiet.lastHeartbeat -isnot [long]) -or
            $proof.quiet.lastHeartbeat -le 0 -or $proof.quiet.checkedAt - $proof.quiet.lastHeartbeat -lt 1199000 -or
            [Math]::Abs([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [long]$proof.quiet.checkedAt) -gt 120000) {
            throw 'Evidencia temporal Jarvis nao confirmada ou expirada. Nao prossiga.'
        }
        if ($cleanupGate -and [long]$JarvisPrazoEsperado -gt $proof.quiet.checkedAt) {
            throw 'Janela anterior Jarvis nao expirou no relogio D1. Sem deploy.'
        }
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
    $pilotGateArgs = @()
    if ($pilotSource) {
        $pilotGateArgs = @($ProducaoCommitEsperado,$PreviewCommitAnterior)
        if ($cleanupGate) { $pilotGateArgs += @('cleanup',$JarvisTarefaEsperada,$JarvisReciboEsperado,$JarvisPrazoEsperado) }
    }
    $pre = node scripts\preflight-preview.mjs pre $revision $RamoFonte $ProducaoDeploymentEsperado $PreviewDeploymentAnterior @pilotGateArgs
    if ($LASTEXITCODE -ne 0) { throw 'Preflight nao confirmado. Sem deploy.' }
    $preflight = $pre | Out-String | ConvertFrom-Json
    Assert-JarvisOffProof $preflight pre
    $expectedSchema = if ($localValidationOnly) { "016+jarvis_tasks" } else { "016" }
    if ($preflight.ok -ne $true -or $preflight.authorizedCommit -cne $revision -or $preflight.deployBranch -cne $deployBranch -or
        $preflight.production.id -ne $ProducaoDeploymentEsperado -or $preflight.current.id -ne $PreviewDeploymentAnterior -or
        $preflight.rolloutReady -ne $true -or $preflight.schema.through -cne $expectedSchema -or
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

    $post = node scripts\preflight-preview.mjs post $revision $RamoFonte $ProducaoDeploymentEsperado $PreviewDeploymentAnterior @pilotGateArgs
    if ($LASTEXITCODE -ne 0) { throw 'Execucao de deploy retornou, mas novo alias nao confirmado. Confira a Cloudflare; nao repita o deploy.' }
    $postflight = $post | Out-String | ConvertFrom-Json
    Assert-JarvisOffProof $postflight post
    if ($pilotSource -and (
            ($preflight.jarvis.project | ConvertTo-Json -Depth 6 -Compress) -cne ($postflight.jarvis.project | ConvertTo-Json -Depth 6 -Compress) -or
            ($preflight.jarvis.history | ConvertTo-Json -Depth 6 -Compress) -cne ($postflight.jarvis.history | ConvertTo-Json -Depth 6 -Compress) -or
            $preflight.jarvis.queueRows -ne $postflight.jarvis.queueRows -or
            ($preflight.jarvis.deployed.flag -ceq 'OFF' -and
            ($preflight.jarvis.deployed | ConvertTo-Json -Depth 6 -Compress) -cne ($postflight.jarvis.deployed | ConvertTo-Json -Depth 6 -Compress)))) {
        throw 'Prova Jarvis P10A mudou apos deploy. Nao repita; confira Cloudflare.'
    }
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
