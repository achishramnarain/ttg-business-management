$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$sourcePath = Join-Path $PSScriptRoot '..\public\ttg-logo.png'
$resourceRoot = Join-Path $PSScriptRoot '..\android\app\src\main\res'
$webIconRoot = Join-Path $PSScriptRoot '..\public\icons'
New-Item -ItemType Directory -Force -Path $webIconRoot | Out-Null
$source = [System.Drawing.Bitmap]::FromFile((Resolve-Path $sourcePath))
$background = $source.GetPixel(0, 0)
$transparentLogo = [System.Drawing.Bitmap]::new(
    $source.Width,
    $source.Height,
    [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
)

for ($x = 0; $x -lt $source.Width; $x++) {
    for ($y = 0; $y -lt $source.Height; $y++) {
        $pixel = $source.GetPixel($x, $y)
        $distance = [Math]::Abs($pixel.R - $background.R) +
            [Math]::Abs($pixel.G - $background.G) +
            [Math]::Abs($pixel.B - $background.B)
        if ($distance -lt 24) {
            $transparentLogo.SetPixel($x, $y, [System.Drawing.Color]::Transparent)
        } else {
            $transparentLogo.SetPixel($x, $y, $pixel)
        }
    }
}

$foregroundSizes = @{
    'mipmap-mdpi' = 108
    'mipmap-hdpi' = 162
    'mipmap-xhdpi' = 216
    'mipmap-xxhdpi' = 324
    'mipmap-xxxhdpi' = 432
}

foreach ($directory in $foregroundSizes.Keys) {
    $size = $foregroundSizes[$directory]
    $canvas = [System.Drawing.Bitmap]::new(
        $size,
        $size,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($canvas)
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $logoHeight = [int]($size * $source.Height / $source.Width)
    $top = [int](($size - $logoHeight) / 2)
    $graphics.DrawImage($transparentLogo, 0, $top, $size, $logoHeight)
    $canvas.Save((Join-Path $resourceRoot "$directory\ic_launcher_foreground.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $canvas.Dispose()
}

$legacySizes = @{
    'mipmap-mdpi' = 48
    'mipmap-hdpi' = 72
    'mipmap-xhdpi' = 96
    'mipmap-xxhdpi' = 144
    'mipmap-xxxhdpi' = 192
}

foreach ($directory in $legacySizes.Keys) {
    $size = $legacySizes[$directory]
    $icon = [System.Drawing.Bitmap]::new(
        $size,
        $size,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($icon)
    $graphics.Clear($background)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $logoHeight = [int]($size * $source.Height / $source.Width)
    $top = [int](($size - $logoHeight) / 2)
    $graphics.DrawImage($transparentLogo, 0, $top, $size, $logoHeight)
    $icon.Save((Join-Path $resourceRoot "$directory\ic_launcher.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $icon.Save((Join-Path $resourceRoot "$directory\ic_launcher_round.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $icon.Dispose()
}

foreach ($size in @(180, 192, 512)) {
    $icon = [System.Drawing.Bitmap]::new(
        $size,
        $size,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($icon)
    $graphics.Clear([System.Drawing.Color]::FromArgb(9, 26, 56))
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $logoWidth = [int]($size * 0.68)
    $logoHeight = [int]($logoWidth * $source.Height / $source.Width)
    $left = [int](($size - $logoWidth) / 2)
    $top = [int](($size - $logoHeight) / 2)
    $graphics.DrawImage($transparentLogo, $left, $top, $logoWidth, $logoHeight)
    $fileName = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
    $icon.Save((Join-Path $webIconRoot $fileName), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $icon.Dispose()
}

$splashPaths = Get-ChildItem -Path $resourceRoot -Directory |
    Where-Object { $_.Name -like 'drawable*' } |
    ForEach-Object { Join-Path $_.FullName 'splash.png' } |
    Where-Object { Test-Path $_ }

foreach ($splashPath in $splashPaths) {
    $target = [System.Drawing.Bitmap]::FromFile($splashPath)
    $width = $target.Width
    $height = $target.Height
    $target.Dispose()

    $splash = [System.Drawing.Bitmap]::new(
        $width,
        $height,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($splash)
    $graphics.Clear([System.Drawing.Color]::FromArgb(9, 26, 56))
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $logoWidth = [int]($width * 0.56)
    $logoHeight = [int]($logoWidth * $source.Height / $source.Width)
    $left = [int](($width - $logoWidth) / 2)
    $top = [int](($height - $logoHeight) / 2)
    $graphics.DrawImage($transparentLogo, $left, $top, $logoWidth, $logoHeight)
    $splash.Save($splashPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $splash.Dispose()
}

$transparentLogo.Dispose()
$source.Dispose()
Write-Output 'Generated web/Android launcher icons and branded splash screens from public/ttg-logo.png.'
