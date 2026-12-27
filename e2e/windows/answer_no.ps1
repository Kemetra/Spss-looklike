# Waits for the question of the installer, "Try again now?", and answers No. hands.ps1 only knows the button Next.
param([Parameter(Mandatory)][string]$Process)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Question {
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr w, int id);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  const int Yes = 6, No = 7;
  public static string Answer(int[] pids) {
    string words = null;
    EnumWindows((w, l) => { uint p; GetWindowThreadProcessId(w, out p);
      if (Array.IndexOf(pids, (int)p) < 0 || !IsWindowVisible(w) || GetDlgItem(w, Yes) == IntPtr.Zero || GetDlgItem(w, No) == IntPtr.Zero) return true;
      var all = new List<string>();
      EnumChildWindows(w, (c, x) => { var s = new StringBuilder(2048); GetWindowText(c, s, 2048); all.Add(s.ToString()); return true; }, IntPtr.Zero);
      words = string.Join(" | ", all);
      PostMessage(w, 0x111, new IntPtr(No), GetDlgItem(w, No)); // WM_COMMAND
      return false; }, IntPtr.Zero);
    return words;
  }
}
'@
$end = (Get-Date).AddMinutes(6)
while ((Get-Date) -lt $end) {
  $ids = @(Get-Process $Process -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
  if ($ids.Count) {
    $words = [Question]::Answer([int[]]$ids)
    if ($words) { Write-Output "asked: $words"; exit 0 }
  }
  Start-Sleep -Milliseconds 500
}
throw 'The installer asked nothing'
