# Open a mod or map in the SC2 Editor, wait until it has loaded, dump its symbol registries and close it.
# Only the editor started here is touched. Loaded = the window title names the document (or the
# Messages window of a finished load is in front); the dump follows 20 s later.
# "gone" means the editor closed by itself (a crash).
#   powershell -ExecutionPolicy Bypass -File tools/symbol-registry/measure.ps1 <document> <out.jsonl> [max seconds = 900]
param([Parameter(Mandatory)][string]$Document, [Parameter(Mandatory)][string]$Out, [int]$MaxSeconds = 900)
$ErrorActionPreference = 'Stop'
$install = Resolve-Path (Join-Path $PSScriptRoot '../../../..')
$editor = Join-Path $install 'Support64/SC2Editor_x64.exe'
$process = Start-Process -FilePath $editor -ArgumentList ('"' + (Resolve-Path $Document) + '"') -PassThru
Write-Host "editor pid $($process.Id)"
$started = Get-Date; $quiet = 0; $last = $null; $opened = $null
try {
  while (((Get-Date) - $started).TotalSeconds -lt $MaxSeconds) {
    Start-Sleep -Seconds 10
    $process.Refresh()
    if ($process.HasExited) { Write-Host "gone, exit code $($process.ExitCode)"; exit 2 }
    $cpu = $process.TotalProcessorTime.TotalSeconds
    # A modal "Error" (missing dependency file, data errors) waits for an answer: report and stop.
    if ($process.MainWindowTitle -eq 'Error') { Write-Host 'modal Error dialog (read it with a window-text dump), stopping'; exit 3 }
    if ($process.MainWindowTitle -like '*`[*' -or $process.MainWindowTitle -like 'Messages - *') {
      if ($null -eq $opened) { $opened = Get-Date }
      # Registries are filled once the data has loaded; dump soon, the editor sometimes exits after a
      # lost D3D9 device a minute or two later (22.12).
      if (((Get-Date) - $opened).TotalSeconds -ge 20) { $last = $cpu; break }
    }
    $last = $cpu
  }
  Write-Host ("dumping after {0:n0} s, title '{1}'" -f ((Get-Date) - $started).TotalSeconds, $process.MainWindowTitle)
  python (Join-Path $PSScriptRoot 'dump-registries.py') $process.Id $Out
  if ($LASTEXITCODE) { throw "dump failed: $LASTEXITCODE" }
} finally {
  $process.Refresh()
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
}
