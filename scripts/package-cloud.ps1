$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$deploymentDirectory = Join-Path $projectRoot 'dist-deploy'
New-Item -ItemType Directory -Path $deploymentDirectory -Force | Out-Null
$functionFiles = @(
    (Join-Path $projectRoot 'dist-cloud/index.js'),
    (Join-Path $projectRoot 'dist-cloud/package.json'),
    (Join-Path $projectRoot 'dist-cloud/package-lock.json'),
    (Join-Path $projectRoot 'dist-cloud/node_modules')
)
foreach ($functionFile in $functionFiles) {
    if (-not (Test-Path -LiteralPath $functionFile)) { throw "Missing build file $functionFile" }
}
Compress-Archive -LiteralPath $functionFiles -DestinationPath (Join-Path $deploymentDirectory 'band-api.zip') -Force
Compress-Archive -Path (Join-Path $projectRoot 'dist/*') -DestinationPath (Join-Path $deploymentDirectory 'web.zip') -Force
Write-Output 'Generated dist-deploy/band-api.zip and dist-deploy/web.zip'
