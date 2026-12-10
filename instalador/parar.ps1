# Desliga o servidor do Feital Voz instalado nesta pasta (usado pelo instalador e pelo desinstalador).
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$PSScriptRoot\*" } | Stop-Process -Force
