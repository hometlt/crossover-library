# Open a mod or map in the SC2 Editor, wait until it has loaded, dump its symbol registries and close it.
# Only the editor started here is touched. Loaded = the window title names the document (or the
# Messages window of a finished load is in front) and no Activity dialog is shown; the dump follows 20 s later.
# "gone" means the editor closed by itself (a crash).
#   powershell -ExecutionPolicy Bypass -File tools/symbol-registry/measure.ps1 <document> <out.jsonl> [max seconds = 900]
param([Parameter(Mandatory)][string]$Document, [Parameter(Mandatory)][string]$Out, [int]$MaxSeconds = 900)
$ErrorActionPreference = 'Stop'
# Visible window titles of one process (the "Activity" dialog is shown while a document loads).
Add-Type -Namespace SymbolRegistry -Name Windows -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, System.IntPtr parameter);
public delegate bool EnumProc(System.IntPtr window, System.IntPtr parameter);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr window, out uint process);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr window);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(System.IntPtr window, System.Text.StringBuilder text, int length);
public static System.Collections.Generic.List<string> Titles(uint id) {
  var titles = new System.Collections.Generic.List<string>();
  EnumWindows((window, parameter) => { uint owner; GetWindowThreadProcessId(window, out owner);
    if (owner == id && IsWindowVisible(window)) { var text = new System.Text.StringBuilder(512); GetWindowText(window, text, 512); titles.Add(text.ToString()); }
    return true; }, System.IntPtr.Zero);
  return titles;
}
'@
$install = Resolve-Path (Join-Path $PSScriptRoot '../../../..')
$editor = Join-Path $install 'Support64/SC2Editor_x64.exe'
$process = Start-Process -FilePath $editor -ArgumentList ('"' + (Resolve-Path $Document) + '"') -PassThru
Write-Host "editor pid $($process.Id)"
$started = Get-Date; $opened = $null; $loaded = $false
try {
  while (((Get-Date) - $started).TotalSeconds -lt $MaxSeconds) {
    Start-Sleep -Seconds 10
    $process.Refresh()
    if ($process.HasExited) { Write-Host "gone, exit code $($process.ExitCode)"; exit 2 }
    # A modal "Error" (missing dependency file, data errors) waits for an answer: report and stop.
    if ($process.MainWindowTitle -eq 'Error') { Write-Host 'modal Error dialog (read it with a window-text dump), stopping'; exit 3 }
    # The Messages window can open while game data is still loading (23.12): also wait until the
    # Activity dialog is gone.
    $loading = [SymbolRegistry.Windows]::Titles([uint32]$process.Id) | Where-Object { $_ -like 'Activity - *' -or $_ -eq 'StarCraft II Editor' }
    if ($null -eq $loading -and ($process.MainWindowTitle -like '*`[*' -or $process.MainWindowTitle -like 'Messages - *')) {
      if ($null -eq $opened) { $opened = Get-Date }
      # Registries are filled once the data has loaded; dump soon, the editor sometimes exits after a
      # lost D3D9 device a minute or two later (22.12).
      if (((Get-Date) - $opened).TotalSeconds -ge 20) { $loaded = $true; break }
    }
  }
  # A dump of an unfinished load looks like a small registry, not like a failure (24.12).
  if (-not $loaded) { Write-Host "not loaded in $MaxSeconds s, title '$($process.MainWindowTitle)', no dump"; exit 4 }
  Write-Host ("dumping after {0:n0} s, title '{1}'" -f ((Get-Date) - $started).TotalSeconds, $process.MainWindowTitle)
  python (Join-Path $PSScriptRoot 'dump-registries.py') $process.Id $Out
  if ($LASTEXITCODE) { throw "dump failed: $LASTEXITCODE" }
} finally {
  $process.Refresh()
  if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
}
