# GitHub's run of the Windows player and of a game made by PocketForge's export (.github/workflows/players.yml):
#   1. the player with no game: --selftest says "no game" (exit 2);
#   2. the game: --selftest reads it back and puts it in its folder (exit 0, its title and size);
#   3. the game opened for real: given 30 seconds, still open, the screen pictured.
param([string]$Player, [string]$Game, [string]$Out)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$Player = (Resolve-Path $Player).Path
$Game = (Resolve-Path $Game).Path
$Out = (Resolve-Path $Out).Path
$report = Join-Path $env:TEMP 'pf-player-selftest.txt'

$p = Start-Process -FilePath $Player -ArgumentList '--selftest' -Wait -PassThru
Write-Host "player alone: exit $($p.ExitCode): $(Get-Content $report -Raw)"
if ($p.ExitCode -ne 2) { throw 'the player with no game should say so' }

$p = Start-Process -FilePath $Game -ArgumentList '--selftest' -Wait -PassThru
$said = Get-Content $report -Raw
Write-Host "game: exit $($p.ExitCode): $said"
if ($p.ExitCode -ne 0 -or $said -notmatch 'title=Racer') { throw "the game wasn't read back" }
$folder = Join-Path $env:LOCALAPPDATA 'PocketForge Games\com.pocketforge.check.racer\game\index.html'
if (-not (Test-Path $folder)) { throw "the game wasn't put in its folder" }

$info = (Get-Item $Game).VersionInfo
Write-Host "Properties: $($info.ProductName) $($info.FileVersion) / $($info.CompanyName)"

$run = Start-Process -FilePath $Game -PassThru
Start-Sleep -Seconds 30
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save((Join-Path $Out 'windows-racer.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$run.Refresh()
if ($run.HasExited) { throw "the game closed by itself (exit $($run.ExitCode))" }
Write-Host "the game ran: $($run.MainWindowTitle)"
Stop-Process -Id $run.Id -Force
