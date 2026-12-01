# Backup semanal dos dados para o Google Drive (trancado com senha).
# -Salvar:   guarda a senha do backup (variável BACKUP_PASSWORD) criptografada para o seu usuário do Windows.
# -Agendar:  cria a tarefa do Windows que roda todo domingo ao meio-dia (ou assim que o PC ligar, se estava desligado).
param([switch]$Salvar, [switch]$Agendar)

$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:APPDATA 'financas'
$file = Join-Path $dir 'tokens.json'
$log = Join-Path $dir 'backup.log'

$saved = @{}
if (Test-Path $file) { (Get-Content $file -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $saved[$_.Name] = $_.Value } }

if ($Salvar) {
  if (-not $env:BACKUP_PASSWORD) { Write-Error 'Falta BACKUP_PASSWORD' }
  New-Item -ItemType Directory -Force $dir | Out-Null
  $saved['BACKUP_PASSWORD'] = ConvertTo-SecureString $env:BACKUP_PASSWORD -AsPlainText -Force | ConvertFrom-SecureString
  $saved | ConvertTo-Json | Set-Content $file -Encoding utf8
  Write-Output 'Senha do backup guardada (criptografada).'
}

if ($Agendar) {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 12:00
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
  Register-ScheduledTask -TaskName 'Financas - backup semanal' -Action $action -Trigger $trigger -Settings $settings -Description 'Backup do app Finanças para o Google Drive' -Force | Out-Null
  Write-Output 'Tarefa agendada: todo domingo, 12:00 (ou quando o PC ligar).'
}

foreach ($n in 'SUPABASE_ACCESS_TOKEN', 'BACKUP_PASSWORD') {
  if (-not [Environment]::GetEnvironmentVariable($n) -and $saved[$n]) {
    $ss = ConvertTo-SecureString $saved[$n]
    Set-Item "env:$n" ([Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($ss)))
  }
}

Set-Location (Split-Path $PSScriptRoot)
$ErrorActionPreference = 'Continue'
$out = node scripts/backup.mjs 2>&1 | Out-String
$code = $LASTEXITCODE
"[$(Get-Date -Format 'yyyy-MM-dd HH:mm')] $($out.Trim())" | Add-Content $log -Encoding utf8
Write-Output $out.Trim()
exit $code
