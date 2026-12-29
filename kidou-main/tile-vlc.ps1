param(
    [Parameter(Mandatory = $true)]
    [string]$Pids,
    [int]$Cols = 3,
    [int]$Rows = 2
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class VlcTileNative {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
}
"@

[void][VlcTileNative]::SetProcessDPIAware()

$pidList = @()
foreach ($token in ($Pids -split ',')) {
    $trimmed = $token.Trim()
    if ($trimmed -match '^\d+$') {
        $pidList += [int]$trimmed
    }
}

if ($pidList.Count -eq 0) {
    exit 0
}

$workArea = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$cellWidth = [int][math]::Floor($workArea.Width / $Cols)
$cellHeight = [int][math]::Floor($workArea.Height / $Rows)

function Snap-VlcWindows {
    param([int[]]$TargetPids)
    $readyCount = 0
    for ($i = 0; $i -lt $TargetPids.Count; $i++) {
        $proc = Get-Process -Id $TargetPids[$i] -ErrorAction SilentlyContinue
        if ($null -eq $proc) {
            continue
        }
        $proc.Refresh()
        $hwnd = $proc.MainWindowHandle
        if ($hwnd -ne [IntPtr]::Zero) {
            $col = $i % $Cols
            $row = [int][math]::Floor($i / $Cols)
            $x = $workArea.X + ($col * $cellWidth)
            $y = $workArea.Y + ($row * $cellHeight)
            [void][VlcTileNative]::ShowWindow($hwnd, 9)
            [void][VlcTileNative]::MoveWindow($hwnd, $x, $y, $cellWidth, $cellHeight, $true)
            $readyCount++
        }
    }
    return $readyCount
}

# Wait up to 12 seconds for all VLC windows to initialize and snap them into the grid
$maxAttempts = 60
for ($attempt = 0; $attempt -lt $maxAttempts; $attempt++) {
    $ready = Snap-VlcWindows -TargetPids $pidList
    if ($ready -ge $pidList.Count) {
        break
    }
    Start-Sleep -Milliseconds 200
}

# Extra re-snap passes after media streams open so VLC stays locked in the grid
Start-Sleep -Milliseconds 900
[void](Snap-VlcWindows -TargetPids $pidList)
Start-Sleep -Milliseconds 1200
[void](Snap-VlcWindows -TargetPids $pidList)
