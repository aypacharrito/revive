# Drives a real installer the way a person does: looks at the window through the screen reader interface and presses real keys.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class N {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  public struct RECT { public int L, T, R, B; }
}
'@ -ErrorAction SilentlyContinue
[void][N]::SetProcessDpiAwarenessContext([IntPtr](-4))
$script:Bad = 0; $script:Good = 0
$App = Join-Path $env:LOCALAPPDATA 'Programs\revive-desktop'; $Exe = Join-Path $App 'REVIVE.exe'; $Data = Join-Path $env:APPDATA 'revive-desktop'
$Shots = if ($env:SHOTS) { $env:SHOTS } else { Join-Path $env:TEMP 'shots' }; New-Item -ItemType Directory -Force $Shots | Out-Null
function Check($name, $ok, $more = '') { if ($ok) { $script:Good++; Write-Host "PASS  $name  $more" } else { $script:Bad++; Write-Host "FAIL  $name  $more"; Shot ("fail-" + ($name -replace '[^a-zA-Z0-9]+','-')) } }
function Done { Write-Host "`n$script:Good passed, $script:Bad failed"; if ($script:Bad) { exit 1 }; exit 0 }
function Wait-For([scriptblock]$what, $seconds = 20) { $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.Elapsed.TotalSeconds -lt $seconds) { $v = & $what; if ($v) { return $v }; Start-Sleep -Milliseconds 20 }; return $null }
function Setup-Window { $h = [N]::FindWindow('AppSetupWindow', [NullString]::Value); if ($h -ne [IntPtr]::Zero -and [N]::IsWindowVisible($h)) { return $h } }
# uia.exe asks Windows the way Narrator does. PowerShell's own reader calls every control a "Pane".
$Uia = if ($env:UIA) { $env:UIA } else { "$PSScriptRoot\uia.exe" }; if (!(Test-Path $Uia)) { throw "Build uia.exe first (build-screens.sh)" }
function Parts { if (Setup-Window) { & $Uia list | ForEach-Object { $x = $_ -split '\|'; if ($x.Count -ge 5) { [pscustomobject]@{ Type = $x[0]; Focus = $x[1] -eq '1'; Name = $x[2]; Value = $x[3]; Live = $x[4] } } } } }
function Words { (Parts | Where-Object { $_.Type -eq 'Text' } | Select-Object -First 1).Name }
function See($text, $seconds = 20) { Wait-For { $w = Words; if ($w -like "*$text*") { $w } } $seconds }
function Press($button) { & $Uia press $button; $LASTEXITCODE -eq 0 }
# Every part starts clean, so one failure can't make the next ones fail.
function Reset { $h = Setup-Window; if ($h) { [uint32]$id = 0; [void][N]::GetWindowThreadProcessId($h, [ref]$id); Write-Host "(closing a setup window left open: $(Words))"; Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500 }; Stop-App }
function Part($name) { Reset; Write-Host "--- $name" }
function Key([byte]$k) { $h = Setup-Window; if ($h) { [void][N]::SetForegroundWindow($h) }; Start-Sleep -Milliseconds 60; [N]::keybd_event($k, 0, 0, [UIntPtr]::Zero); [N]::keybd_event($k, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120 }
function Shot($name) { try { $b = [Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $i.Size); $i.Save((Join-Path $Shots "$name.png")); $g.Dispose(); $i.Dispose() } catch { Write-Host "no picture: $_" } }
function Shot-Window($name) { $h = Setup-Window; if (!$h) { return }; $r = New-Object N+RECT; [void][N]::GetWindowRect($h, [ref]$r); $i = New-Object Drawing.Bitmap ($r.R - $r.L + 40), ($r.B - $r.T + 40); $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($r.L - 20, $r.T - 20, 0, 0, $i.Size); $i.Save((Join-Path $Shots "$name.png")); $g.Dispose(); $i.Dispose() }
function App-Running { @(Get-Process REVIVE -ErrorAction SilentlyContinue).Count }
function Stop-App { Get-Process REVIVE -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; [void](Wait-For { !(App-Running) } 10); Start-Sleep -Milliseconds 300 }
function Version { if (Test-Path $Exe) { (Get-Item $Exe).VersionInfo.ProductVersion -replace '\.0$','' } }
function Uninstall-Key { Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall -ErrorAction SilentlyContinue | Get-ItemProperty | Where-Object { $_.DisplayName -like 'REVIVE*' } }
function Print($folder) { if (!(Test-Path $folder)) { return '' }; (Get-ChildItem $folder -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName.Substring($folder.Length) + ' ' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash }) -join "`n" }
function Wipe { Stop-App; $k = Uninstall-Key; if ($k) { Start-Process "$App\Uninstall REVIVE.exe" '/S' -Wait -ErrorAction SilentlyContinue; [void](Wait-For { !(Test-Path $Exe) } 20) }; Start-Sleep -Milliseconds 700; Remove-Item $App, "$App.new", "$App.old", $Data, (Join-Path $env:LOCALAPPDATA 'revive-desktop-updater') -Recurse -Force -ErrorAction SilentlyContinue }
function Quiet($file, $more = '') { $p = Start-Process $file "/S $more" -PassThru; $p.WaitForExit(120000) | Out-Null; $p.ExitCode }
function Fill-Data { New-Item -ItemType Directory -Force "$Data\saves\made up game" | Out-Null; 1..40 | ForEach-Object { $b = New-Object byte[] 40000; (New-Object Random $_).NextBytes($b); [IO.File]::WriteAllBytes("$Data\saves\made up game\save $_ $([char]241).sav", $b) }; Set-Content "$Data\my-note.json" '{"made":"up"}' }
