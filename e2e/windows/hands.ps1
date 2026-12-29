# The hands of a person at the computer: presses the buttons of the installer, fills the file windows of
# Windows and takes pictures of the whole screen. Playwright only reaches inside the app's own window.
param(
  [Parameter(Mandatory)][ValidateSet('wizard', 'file', 'message', 'shot', 'version')][string]$Do,
  [string]$Program,   # wizard: the installer to run; version: the program to look at
  [string]$Path,      # file: what to write in the file window
  [string]$Process = 'thesis-studio',
  [string]$Shots,
  [string]$Name = 'shot'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Hands {
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr w, uint message, IntPtr size, StringBuilder s, uint how, uint ms, out IntPtr answer);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr w);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr w, int id);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr w);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w, uint which);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, uint x, uint y, uint data, IntPtr extra);
  static string Class(IntPtr w) { var s = new StringBuilder(256); GetClassName(w, s, 256); return s.ToString(); }
  public static string Text(IntPtr w) { var s = new StringBuilder(2048); GetWindowText(w, s, 2048); return s.ToString(); }
  // GetWindowText does not reach the text in a box of another program; asking the box itself (WM_GETTEXT) does.
  public static string Inside(IntPtr box) {
    var s = new StringBuilder(2048); IntPtr n;
    return SendMessageTimeout(box, 0x0D, new IntPtr(2048), s, 2, 5000, out n) == IntPtr.Zero ? "(no answer)" : s.ToString();
  }
  public static string InFront() { var w = GetForegroundWindow(); return Class(w) + ": " + Words(w); }
  public static bool Open(IntPtr w) { return IsWindowVisible(w); }
  public static IntPtr Dialog(int[] pids) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((w, l) => { uint p; GetWindowThreadProcessId(w, out p);
      if (Array.IndexOf(pids, (int)p) >= 0 && IsWindowVisible(w) && Class(w) == "#32770") { found = w; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  public static string Words(IntPtr d) {
    var all = new List<string>(); all.Add(Text(d));
    EnumChildWindows(d, (w, l) => { if (IsWindowVisible(w) && Text(w).Length > 0) all.Add(Text(w)); return true; }, IntPtr.Zero);
    return string.Join(" | ", all);
  }
  public static IntPtr FileName(IntPtr d) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(d, (w, l) => { if (Class(w) == "Edit" && IsWindowVisible(w) && Class(GetParent(w)).StartsWith("ComboBox")) { found = w; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  // The mouse itself: a click sent as a message (BM_CLICK) does nothing on the last page of the installer.
  public static void Press(IntPtr w) { Press(w, IntPtr.Zero, null); }
  // With the words of a window: looks at it once more right before the click, and leaves the button alone if they changed.
  public static bool Press(IntPtr w, IntPtr d, string words) {
    Rect r; GetWindowRect(w, out r);
    SetWindowPos(GetAncestor(w, 2), new IntPtr(-1), 0, 0, 0, 0, 0x43); // above the others, same place and size
    SetCursorPos((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2);
    System.Threading.Thread.Sleep(150);
    if (words != null && (!IsWindowEnabled(w) || Words(d) != words)) return false;
    mouse_event(2, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(60); mouse_event(4, 0, 0, 0, IntPtr.Zero);
    return true;
  }
}
'@

function Shot([string]$name) {
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path $Shots "$name.png"))
}

function Wait-Dialog([int]$seconds) {
  for ($i = 0; $i -lt $seconds * 5; $i++) {
    $ids = @(Get-Process $Process -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
    if ($ids.Count) {
      $d = [Hands]::Dialog([int[]]$ids)
      if ($d -ne [IntPtr]::Zero) { return $d }
    }
    Start-Sleep -Milliseconds 200
  }
  Shot "no-window"
  throw "No window of $Process appeared"
}

switch ($Do) {
  'shot' { Shot $Name }
  'version' { Write-Output (Get-Item -LiteralPath $Program).VersionInfo.ProductVersion }
  'message' {
    $d = Wait-Dialog 30
    Start-Sleep -Milliseconds 500
    Shot $Name
    Write-Output ([Hands]::Words($d))
    # No, so that no browser opens. A message without a question has only its OK.
    foreach ($id in 7, 2, 1) {
      $button = [Hands]::GetDlgItem($d, $id)
      if ($button -ne [IntPtr]::Zero) { [Hands]::Press($button); break }
    }
  }
  'file' {
    $d = Wait-Dialog 20
    $box = [IntPtr]::Zero
    for ($i = 0; $i -lt 50 -and $box -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 200; $box = [Hands]::FileName($d) }
    if ($box -eq [IntPtr]::Zero) { Shot "$Name-no-box"; throw "The file window has no place for a name: $([Hands]::Words($d))" }
    Start-Sleep -Milliseconds 500
    # Once the window still held the name that it proposes, seconds after the path was pasted (28 December 2026). A
    # person would paste again, so do that, and say it. The path has to be in the box before Enter all the same.
    for ($try = 1; $try -le 3; $try++) {
      # Pasted from the keyboard: text that is only put in the box is shown, but the save window ignores it.
      [Hands]::Press($box)
      Set-Clipboard $Path
      [System.Windows.Forms.SendKeys]::SendWait('^a')
      [System.Windows.Forms.SendKeys]::SendWait('^v')
      Start-Sleep -Milliseconds 700
      Shot $Name
      # Keys go to whatever window is in front. If they went astray, say so here, and not as a wait that ends later.
      for ($i = 0; $i -lt 30 -and -not [string]::Equals([Hands]::Inside($box), $Path, 'Ordinal'); $i++) { Start-Sleep -Milliseconds 100 }
      $inside = [Hands]::Inside($box)
      if ([string]::Equals($inside, $Path, 'Ordinal')) { break }
      Shot "$Name-not-taken-$try"
      Write-Output "the file window ($Name) did not take the path at try ${try}: its box holds '$inside', in front is $([Hands]::InFront())"
    }
    if (-not [string]::Equals($inside, $Path, 'Ordinal')) { throw "The file window did not take the path. Its box holds '$inside'. In front is $([Hands]::InFront())" }
    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    $since = Get-Date
    while ([Hands]::Open($d) -and ((Get-Date) - $since).TotalSeconds -lt 10) { Start-Sleep -Milliseconds 100 }
    $took = [math]::Round(((Get-Date) - $since).TotalSeconds, 1)
    if ([Hands]::Open($d)) {
      Shot "$Name-still-open"
      throw "The file window did not close after Enter; the picture $Name-still-open shows why. Its box holds '$([Hands]::Inside($box))'. In front is $([Hands]::InFront())"
    }
    if ($took -gt 1) { Write-Output "the file window ($Name) took $took seconds to close" }
  }
  'wizard' {
    $setup = Start-Process $Program -PassThru
    # A page is read whole before it is passed: on 28 December 2026 a page was read half drawn, and the page after the
    # next press never came into the log. So a page has to say the same twice, and once pressed it gets time to go away.
    $seen = ''; $page = 0; $pressed = ''; $since = Get-Date
    # Adding WebView2 is the slow part; after the page that names it, nothing takes this long.
    $end = (Get-Date).AddMinutes(8)
    while (-not $setup.HasExited) {
      # Over an older version the installer hides itself and starts the uninstaller of that one, which has pages of its own.
      $ids = @($setup.Id) + @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($setup.Id)" | Where-Object Name -like '*uninst*' | Select-Object -ExpandProperty ProcessId)
      if ((Get-Date) -gt $end) {
        Shot "$Name-stuck"
        $d = [Hands]::Dialog([int[]]$ids)
        Write-Output "stuck at: $(if ($d -eq [IntPtr]::Zero) { 'no window' } else { [Hands]::Words($d) })"
        Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $setup.Id -or $_.Name -match 'thesis|webview|explorer' } |
          ForEach-Object { Write-Output "  $($_.ProcessId) from $($_.ParentProcessId): $($_.Name)" }
        throw 'The installer did not finish'
      }
      $d = [Hands]::Dialog([int[]]$ids)
      if ($d -ne [IntPtr]::Zero) {
        $next = [Hands]::GetDlgItem($d, 1)
        if ($next -ne [IntPtr]::Zero -and [Hands]::IsWindowEnabled($next)) {
          Start-Sleep -Milliseconds 700
          $words = [Hands]::Words($d)
          Start-Sleep -Milliseconds 500
          # A window that is still busy with its page does not answer.
          if ([Hands]::Inside($d) -eq '(no answer)' -or [Hands]::Words($d) -cne $words) { continue }
          if ($words -cne $seen) { $page++; Shot "$Name-$page"; Write-Output "page $page at $(Get-Date -Format HH:mm:ss.fff): $words"; $seen = $words }
          if ("$d $words" -ceq $pressed) {
            if (((Get-Date) - $since).TotalSeconds -lt 10) { Start-Sleep -Milliseconds 200; continue }
            Write-Output "page $page is still there 10 seconds after the press; pressing again"
          }
          if ([Hands]::Press($next, $d, $words)) { $pressed = "$d $words"; $since = Get-Date }
          else { Write-Output "page $page changed before the press, so it was not pressed; now: $([Hands]::Words($d))" }
        }
      }
      Start-Sleep -Milliseconds 800
    }
    Write-Output "installer finished with code $($setup.ExitCode)"
    if ($setup.ExitCode -ne 0) { throw 'The installer failed' }
  }
}
