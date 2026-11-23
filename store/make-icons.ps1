$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

function Resize($srcPath, $dstPath, $size) {
  $src = [System.Drawing.Image]::FromFile($srcPath)
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $gfx = [System.Drawing.Graphics]::FromImage($bmp)
  $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $gfx.DrawImage($src, 0, 0, $size, $size)
  $bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $gfx.Dispose(); $bmp.Dispose(); $src.Dispose()
}

$root = Split-Path -Parent $PSScriptRoot
$SourcePng = if ($args.Count -ge 1) { $args[0] } else { Join-Path $root "assets/icons/icon128.png" }
$iconsDir = Join-Path $root "assets/icons"
if (!(Test-Path $iconsDir)) { New-Item -ItemType Directory -Path $iconsDir | Out-Null }

$icon16 = Join-Path $iconsDir "icon16.png"
$icon48 = Join-Path $iconsDir "icon48.png"
$icon128 = Join-Path $iconsDir "icon128.png"

Resize $SourcePng $icon16 16
Resize $SourcePng $icon48 48
Resize $SourcePng $icon128 128

$manifestPath = Join-Path $root "manifest.json"
# Windows PowerShell 5.1 默认按 ANSI(GBK) 读取、按带 BOM 的 UTF-8 写入，会把中文写成乱码，必须显式指定编码
$manifest = Get-Content $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$manifest.icons = @{ '16' = 'assets/icons/icon16.png'; '48' = 'assets/icons/icon48.png'; '128' = 'assets/icons/icon128.png' }
$json = $manifest | ConvertTo-Json -Depth 10
[System.IO.File]::WriteAllText($manifestPath, $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host "Icons generated and manifest updated: $icon16, $icon48, $icon128"
