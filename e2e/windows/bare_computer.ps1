# Makes a GitHub Windows machine like the computer of a person who has neither R nor WebView2, and that
# cannot download WebView2. Only for throw-away machines: it removes programs.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'This removes programs. It runs only on GitHub machines.' }

if (Test-Path 'C:\Program Files\R') { Rename-Item 'C:\Program Files\R' 'R taken away' }
foreach ($key in 'HKLM:\SOFTWARE\R-core', 'HKLM:\SOFTWARE\WOW6432Node\R-core', 'HKCU:\SOFTWARE\R-core') {
  if (Test-Path $key) { Remove-Item $key -Recurse -Force }
}

& "$PSScriptRoot/remove_webview2.ps1"

# The installer must bring WebView2 itself. A download would be a dead end for a person without internet.
$hosts = 'go.microsoft.com', 'msedge.sf.dl.delivery.mp.microsoft.com', 'msedge.api.cdp.microsoft.com', 'msedge.f.tlu.dl.delivery.mp.microsoft.com', 'msedge.b.tlu.dl.delivery.mp.microsoft.com'
Add-Content "$env:SystemRoot\System32\drivers\etc\hosts" ($hosts | ForEach-Object { "`r`n0.0.0.0 $_" })
Clear-DnsClientCache

# WebView2 150 and newer read this setting only from the policies of the machine.
$policy = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
New-Item -Path $policy -Force | Out-Null
New-ItemProperty -Path $policy -Name 'thesis-studio.exe' -Value '--remote-debugging-port=9222' | Out-Null
