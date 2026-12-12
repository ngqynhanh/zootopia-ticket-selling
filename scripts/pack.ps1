<#
  Builds ZooPass and packs it for hosting. Run from anywhere in PowerShell:
      powershell -ExecutionPolicy Bypass -File scripts\pack.ps1
  Output (folder "release" at the project root):
      zoopass-docker.zip  - sources + docker-compose for a server with Docker (recommended)
      zoopass-build.zip   - ready-made files for hosting without Docker:
                              backend/zoopass-backend.jar  (java -jar, needs Java 21+ and PostgreSQL)
                              frontend/                   (static files for any web host / CDN)
                              DEPLOYMENT.md, .env.example  (demo data: see docs/DEPLOYMENT.md)
  Needs: Java 21+, Maven, Node 20+ (the same tools as for local development).
  Note: Vite cannot build from a folder whose path contains "#"; the script then builds in a temporary copy.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root 'release'
$stage = Join-Path $release 'build'

Write-Host '== Cleaning release folder'
if (Test-Path $release) { Remove-Item -Recurse -Force $release }
New-Item -ItemType Directory -Force (Join-Path $stage 'backend'), (Join-Path $stage 'frontend') | Out-Null

Write-Host '== Building backend (mvn package)'
Push-Location (Join-Path $root 'backend')
try {
    mvn -B -q package -DskipTests
    if ($LASTEXITCODE -ne 0) { throw 'Maven build failed' }
    $jar = Get-ChildItem target -Filter 'zoopass-backend-*.jar' | Where-Object { $_.Name -notlike '*.original' } | Select-Object -First 1
    Copy-Item $jar.FullName (Join-Path $stage 'backend\zoopass-backend.jar')
} finally { Pop-Location }

Write-Host '== Building frontend (npm run build)'
$frontend = Join-Path $root 'frontend'
$buildDir = $frontend
$temp = $null
if ($frontend.Contains('#')) {
    $temp = Join-Path $env:TEMP ('zoopass-frontend-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    Write-Host "   path contains '#': building in $temp"
    robocopy $frontend $temp /E /XD node_modules dist /NFL /NDL /NJH /NJS /NP | Out-Null
    $buildDir = $temp
}
Push-Location $buildDir
try {
    $env:VITE_API_BASE_URL = '/api/v1'
    npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    Copy-Item -Recurse (Join-Path $buildDir 'dist\*') (Join-Path $stage 'frontend')
    Copy-Item (Join-Path $buildDir 'nginx.conf') (Join-Path $stage 'nginx.conf')
} finally {
    Pop-Location
    if ($temp) { Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue }
}

Copy-Item (Join-Path $root 'docs\DEPLOYMENT.md'), (Join-Path $root '.env.example') $stage
# tar (bsdtar, built into Windows 10+) writes "/" separators, so the zip also unpacks correctly on Linux
& (Join-Path $env:SystemRoot 'System32\tar.exe') -a -c -f (Join-Path $release 'zoopass-build.zip') -C $stage .
if ($LASTEXITCODE -ne 0) { throw 'zip failed' }

Write-Host '== Packing sources for Docker (git archive of HEAD)'
Push-Location $root
try {
    # core.autocrlf=false keeps Linux line endings (LF) in the package for the server
    git -c core.autocrlf=false archive --format=zip -o (Join-Path $release 'zoopass-docker.zip') HEAD
    if ($LASTEXITCODE -ne 0) { throw 'git archive failed' }
} finally { Pop-Location }

Write-Host ''
Write-Host 'Done:'
Get-ChildItem $release -Filter *.zip | ForEach-Object { '   {0}  ({1:N1} MB)' -f $_.FullName, ($_.Length / 1MB) }
Write-Host 'Next: follow docs/DEPLOYMENT.md'
