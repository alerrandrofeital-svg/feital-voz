# Gera feital-voz.ico (quadrado roxo->azul com barras de onda de voz), no mesmo estilo do favicon.
Add-Type -AssemblyName System.Drawing
$saida = Join-Path (Split-Path $PSScriptRoot) 'feital-voz.ico'
$pngs = @()
foreach ($t in 256, 64, 48, 32, 16) {
  $bmp = New-Object System.Drawing.Bitmap $t, $t
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $k = $t / 32.0
  $r = 9 * $k
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, 2*$r, 2*$r, 180, 90); $path.AddArc($t-2*$r-1, 0, 2*$r, 2*$r, 270, 90)
  $path.AddArc($t-2*$r-1, $t-2*$r-1, 2*$r, 2*$r, 0, 90); $path.AddArc(0, $t-2*$r-1, 2*$r, 2*$r, 90, 90); $path.CloseFigure()
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0,0), (New-Object System.Drawing.Point $t,$t), ([System.Drawing.Color]::FromArgb(140,81,255)), ([System.Drawing.Color]::FromArgb(81,111,255))
  $g.FillPath($grad, $path)
  # brilho "gota" na metade de cima
  $g.SetClip($path)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(60,255,255,255))), 0, 0, $t, $t*0.48)
  $g.ResetClip()
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([Math]::Max(1.2, 2.4*$k))
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  foreach ($b in @(@(8,18,14), @(12,22,10), @(16,25,7), @(20,21,11), @(24,17,15))) {
    $g.DrawLine($pen, $b[0]*$k, $b[1]*$k, $b[0]*$k, $b[2]*$k)
  }
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngs += ,@($t, $ms.ToArray())
  $g.Dispose(); $bmp.Dispose()
}
# monta o .ico com as imagens PNG dentro
$fs = [System.IO.File]::Create($saida); $w = New-Object System.IO.BinaryWriter $fs
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$pngs.Count)
$offset = 6 + 16 * $pngs.Count
foreach ($p in $pngs) {
  $s = $p[0]; $d = $p[1]
  $w.Write([byte]($(if ($s -ge 256) {0} else {$s}))); $w.Write([byte]($(if ($s -ge 256) {0} else {$s})))
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([UInt16]1); $w.Write([UInt16]32)
  $w.Write([UInt32]$d.Length); $w.Write([UInt32]$offset); $offset += $d.Length
}
foreach ($p in $pngs) { $w.Write([byte[]]$p[1]) }
$w.Close()
"ok: $saida"
