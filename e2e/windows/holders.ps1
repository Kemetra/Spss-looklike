# Writes down which programs hold the app's file, before it is removed. The uninstaller asks Windows the same (Restart
# Manager), and without questions (/S) it ends all of them. Only looks. Runs only on a throw-away GitHub Windows machine.
param([Parameter(Mandatory)][string]$Path, [Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
# It is no check, so it says what went wrong and ends well.
trap { Write-Output "not known: $_"; exit 0 }
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Holders {
  [StructLayout(LayoutKind.Sequential)] struct Unique { public int Id; public System.Runtime.InteropServices.ComTypes.FILETIME Started; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Info {
    public Unique Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=256)] public string App;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=64)] public string Service;
    public int Type; public uint Status; public uint Session; [MarshalAs(UnmanagedType.Bool)] public bool Restartable;
  }
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)] static extern int RmStartSession(out uint session, int flags, StringBuilder key);
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)] static extern int RmRegisterResources(uint session, uint files, string[] names, uint apps, IntPtr a, uint services, string[] s);
  [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint session, out uint needed, ref uint count, [In, Out] Info[] all, ref uint reasons);
  [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint session);
  public static string[] Of(string path) {
    uint session; var said = new List<string>();
    int code = RmStartSession(out session, 0, new StringBuilder(64));
    if (code != 0) return new[] { "no session: " + code };
    try {
      code = RmRegisterResources(session, 1, new[] { path }, 0, IntPtr.Zero, 0, null);
      if (code != 0) return new[] { "not registered: " + code };
      uint needed, count = 64, reasons = 0; var all = new Info[64];
      code = RmGetList(session, out needed, ref count, all, ref reasons);
      if (code != 0) return new[] { "no list: " + code + ", needed " + needed };
      for (int i = 0; i < count; i++) said.Add(all[i].Process.Id + " " + all[i].App + " service '" + all[i].Service + "' type " + all[i].Type);
    } finally { RmEndSession(session); }
    return said.ToArray();
  }
}
'@
$found = [Holders]::Of($Path)
$lines = @("$(Get-Date -Format HH:mm:ss) holding ${Path}: $($found.Count)") + $found
$lines | Tee-Object -FilePath $Out
