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
$functionZip = Join-Path $deploymentDirectory 'band-api.zip'
Compress-Archive -LiteralPath $functionFiles -DestinationPath $functionZip -Force
$functionZipSize = (Get-Item -LiteralPath $functionZip).Length
if ($functionZipSize -gt (1536 * 1024)) {
    throw "dist-deploy/band-api.zip is $functionZipSize bytes and exceeds the 1.5 MB zip deployment limit."
}
Compress-Archive -Path (Join-Path $projectRoot 'dist/*') -DestinationPath (Join-Path $deploymentDirectory 'web.zip') -Force
Write-Output "Generated dist-deploy/band-api.zip ($functionZipSize bytes) and dist-deploy/web.zip"
