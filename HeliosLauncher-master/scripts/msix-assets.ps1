param(
    [Parameter(Mandatory=$true)][string]$Source,
    [Parameter(Mandatory=$true)][string]$Destination
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$image = [System.Drawing.Image]::FromFile($Source)
try {
    foreach ($item in @(@{Name='StoreLogo.png';Size=50},@{Name='Square44x44Logo.png';Size=44},@{Name='Square150x150Logo.png';Size=150})) {
        $bitmap = [System.Drawing.Bitmap]::new($item.Size, $item.Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.Clear([System.Drawing.Color]::FromArgb(255,18,16,26))
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $side = [int]($item.Size * 0.84)
            $offset = [int](($item.Size - $side) / 2)
            $graphics.DrawImage($image, $offset, $offset, $side, $side)
            $bitmap.Save((Join-Path $Destination $item.Name), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $graphics.Dispose()
            $bitmap.Dispose()
        }
    }
} finally {
    $image.Dispose()
}
