param([string]$Program, [string]$Shots)
$ErrorActionPreference = 'Continue'
$src = Get-Content "$PSScriptRoot/hands.ps1" -Raw
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type ([regex]::Match($src, "(?s)Add-Type @'\r?\n(.*?)\r?\n'@").Groups[1].Value)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class More {
  [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr w);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr w, uint m, IntPtr a, IntPtr b, uint f, uint ms, out IntPtr r);
}
'@
Get-Service seclogon | Format-List Name, Status, StartType | Out-String
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' | Format-List EnableLUA, ConsentPromptBehaviorAdmin | Out-String
whoami /groups | Select-String 'Label'
function Walk($setupId, [bool]$untick) {
  $t = Get-Date; $finishAt = $null
  while (Get-Process -Id $setupId -ErrorAction SilentlyContinue) {
    $d = [Hands]::Dialog([int[]]@($setupId))
    if ($d -ne [IntPtr]::Zero) {
      $n = [Hands]::GetDlgItem($d, 1); $text = [Hands]::Text($n)
      if ($n -ne [IntPtr]::Zero -and [Hands]::IsWindowEnabled($n)) {
        Start-Sleep -Milliseconds 500
        if ($text -match 'Finish') {
          if (-not $finishAt) {
            $finishAt = Get-Date; Write-Output "finish page after $([int]((Get-Date) - $t).TotalSeconds) s"
            if ($untick) { $inner = [More]::FindWindowEx($d, 0, '#32770', $null); while ($inner -ne 0) { $b = [More]::FindWindowEx($inner, 0, 'Button', '&Run Thesis Studio'); if ($b -ne 0) { $r = [IntPtr]::Zero; [void][More]::SendMessageTimeout($b, 0xF1, 0, 0, 2, 2000, [ref]$r); 'unticked' }; $inner = [More]::FindWindowEx($d, $inner, '#32770', $null) } }
            [Hands]::Press($n)
          }
          $s = ((Get-Date) - $finishAt).TotalSeconds
          $app = [bool](Get-Process thesis-studio -ErrorAction SilentlyContinue)
          Write-Output "  +$([int]$s) s hung=$([More]::IsHungAppWindow($d)) app=$app icon=$(Test-Path "$HOME/Desktop/Thesis Studio.lnk")"
          if ($s -gt 25) {
            (Get-Process -Id $setupId).Threads | ForEach-Object { "  thread $($_.Id) $($_.ThreadState) $($_.WaitReason)" }
            if ($s -gt 40) { Stop-Process -Id $setupId -Force; 'killed'; return }
            [Hands]::Press($n); 'pressed again'
          }
          Start-Sleep 5
        } else { [Hands]::Press($n) }
      }
    }
    Start-Sleep -Milliseconds 700
  }
  "ended, app=$([bool](Get-Process thesis-studio -ErrorAction SilentlyContinue))"
}
'--- as the journey does'
$p = Start-Process $Program -PassThru; Walk $p.Id $false
Get-Process thesis-studio -ErrorAction SilentlyContinue | Stop-Process -Force
'--- without Run'
$p = Start-Process $Program -PassThru; Walk $p.Id $true
Get-Process thesis-studio -ErrorAction SilentlyContinue | Stop-Process -Force
'--- as a person without administrator rights'
runas /trustlevel:0x20000 "`"$Program`""
Start-Sleep 4
$q = Get-Process Thesis-Studio-Setup -ErrorAction SilentlyContinue | Select-Object -First 1
if ($q) { Walk $q.Id $false } else { 'did not start' }
