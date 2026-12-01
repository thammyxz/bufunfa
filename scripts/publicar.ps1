# Publica o app (banco, funções e telas).
# -Salvar: guarda os tokens do Supabase e da Vercel criptografados para o seu usuário do Windows
#          (%APPDATA%\financas\tokens.json, via DPAPI), para as próximas publicações não pedirem nada.
param([switch]$Salvar)

$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:APPDATA 'financas'
$file = Join-Path $dir 'tokens.json'
$names = 'SUPABASE_ACCESS_TOKEN', 'VERCEL_TOKEN'

if ($Salvar) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  $saved = @{}
  if (Test-Path $file) { (Get-Content $file -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $saved[$_.Name] = $_.Value } }
  foreach ($n in $names) {
    $v = [Environment]::GetEnvironmentVariable($n)
    if ($v) { $saved[$n] = ConvertTo-SecureString $v -AsPlainText -Force | ConvertFrom-SecureString }
  }
  $saved | ConvertTo-Json | Set-Content $file -Encoding utf8
  Write-Output 'Tokens guardados (criptografados) para as próximas publicações.'
}

if (Test-Path $file) {
  (Get-Content $file -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object {
    if (-not [Environment]::GetEnvironmentVariable($_.Name)) {
      $ss = ConvertTo-SecureString $_.Value
      $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($ss))
      Set-Item "env:$($_.Name)" $plain
    }
  }
}

foreach ($n in $names) {
  if (-not [Environment]::GetEnvironmentVariable($n)) { Write-Error "Falta $n. Rode com os tokens uma vez usando -Salvar." }
}

Set-Location (Split-Path $PSScriptRoot)
$ErrorActionPreference = 'Continue'
node scripts/setup-supabase.mjs
if ($LASTEXITCODE) { exit $LASTEXITCODE }
npm run build 2>&1 | Select-Object -Last 2
if ($LASTEXITCODE) { exit $LASTEXITCODE }
node scripts/deploy-vercel.mjs
exit $LASTEXITCODE
