# Takes WebView2 away and makes sure that it is gone.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'This removes a part of Windows. It runs only on GitHub machines.' }
$id = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$places = @(
  @{ Key = "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$id"; Dir = "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application"; Level = '--system-level' }
  @{ Key = "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$id"; Dir = "$env:LOCALAPPDATA\Microsoft\EdgeWebView\Application"; Level = '--user-level' }
)
foreach ($p in $places) {
  $version = (Get-ItemProperty $p.Key -ErrorAction SilentlyContinue).pv
  "WebView2 at $($p.Dir): '$version'"
  Get-ChildItem "$($p.Dir)\*\Installer\setup.exe" -ErrorAction SilentlyContinue | ForEach-Object {
    $done = Start-Process $_.FullName -ArgumentList '--uninstall', '--msedgewebview', $p.Level, '--force-uninstall' -Wait -PassThru
    "its own uninstaller answered $($done.ExitCode)"
  }
  # What a refused uninstall leaves behind.
  if (Test-Path $p.Dir) { Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1; Remove-Item $p.Dir -Recurse -Force }
  if (Test-Path $p.Key) { Remove-Item $p.Key -Recurse -Force }
}
