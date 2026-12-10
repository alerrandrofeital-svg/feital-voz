# Publica uma versão nova do Feital Voz no GitHub. Os apps instalados se atualizam sozinhos.
# Uso:  powershell -ExecutionPolicy Bypass -File publicar.ps1 -Versao 1.0.6 -Notas "o que mudou"
# 1) põe a versão no instalador e monta (montar.ps1); 2) salva o código no repositório (commit + push);
# 3) cria a release vX.Y.Z com o pacote de atualização, o versao.json e o instalador completo.
# Cada versão fica guardada como uma release: dá para baixar qualquer versão anterior.
param([Parameter(Mandatory)][string]$Versao, [string]$Notas = '')
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$app = Split-Path $aqui -Parent
if ($Versao -notmatch '^\d+\.\d+\.\d+$') { throw 'Versão no formato 1.2.3' }
$repo = (Get-Content (Join-Path $aqui 'github.json') -Raw | ConvertFrom-Json).repo
if (-not $repo) { throw 'github.json sem "repo"' }
$gh = (Get-Command gh -ErrorAction SilentlyContinue).Source
if (-not $gh) { $gh = 'C:\Program Files\GitHub CLI\gh.exe' }
# daqui em diante: programas externos (gh, git) escrevem avisos no stderr sem ser erro;
# os erros de verdade são conferidos pelo código de saída ($LASTEXITCODE) e pelos -ErrorAction Stop
$ErrorActionPreference = 'Continue'
& $gh release view "v$Versao" --repo $repo *> $null
if ($LASTEXITCODE -eq 0) { throw "A versão $Versao já foi publicada. Use um número maior." }

# 1. versão no instalador e montagem (pacote + instalador)
$iss = Join-Path $aqui 'feital-voz.iss'
$t = [IO.File]::ReadAllText($iss) -replace '#define AppVersion "[^"]+"', "#define AppVersion ""$Versao"""
[IO.File]::WriteAllText($iss, $t, (New-Object Text.UTF8Encoding($true)))
& (Join-Path $aqui 'montar.ps1') | Out-Null
if (-not $?) { throw 'montar.ps1 falhou' }
$pacote = Join-Path $aqui 'pacote'
if (-not (Test-Path (Join-Path $pacote 'atualizacao.json'))) { throw 'github.json sem repo: o pacote não saberia onde procurar atualização' }

# 2. pacote de atualização (só o código: sem node\ e sem instalado.txt) + versao.json
$tmp = Join-Path $env:TEMP "fv-publicar-$Versao"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory (Join-Path $tmp 'conteudo') | Out-Null
Get-ChildItem $pacote | Where-Object { $_.Name -notin 'node', 'instalado.txt' } | Copy-Item -Destination (Join-Path $tmp 'conteudo') -Recurse -ErrorAction Stop
$zip = Join-Path $tmp 'atualizacao.zip'
Compress-Archive -Path (Join-Path $tmp 'conteudo\*') -DestinationPath $zip -ErrorAction Stop
$sha = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
$json = Join-Path $tmp 'versao.json'
$v = [ordered]@{ versao = $Versao; sha256 = $sha; notas = $Notas; publicado = (Get-Date).ToString('s') }
[IO.File]::WriteAllText($json, ($v | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
$instalador = Join-Path $tmp 'Feital-Voz-Instalador.exe'
Copy-Item (Join-Path $aqui "saida\Feital Voz - Instalador $Versao.exe") $instalador -ErrorAction Stop

# 3. código no repositório (o .gitignore deixa de fora dados, chaves e arquivos gerados)
Push-Location $app
try {
  git add -A
  git diff --cached --quiet
  if ($LASTEXITCODE -ne 0) { git commit -q -m "Versão $Versao" -m $(if ($Notas) { $Notas } else { "Versão $Versao" }) -m 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'; if ($LASTEXITCODE -ne 0) { throw 'commit falhou' } }
  git push -q origin HEAD
  if ($LASTEXITCODE -ne 0) { throw 'push falhou' }
} finally { Pop-Location }

# 4. release com os arquivos (versao.json por último na lista; a release só aparece completa)
$titulo = "Feital Voz $Versao"
& $gh release create "v$Versao" $zip $instalador $json --repo $repo --title $titulo --notes ($(if ($Notas) { $Notas } else { $titulo })) --target main
if ($LASTEXITCODE -ne 0) { throw 'Não consegui criar a release no GitHub' }
Remove-Item $tmp -Recurse -Force
Write-Host "Publicada a versão $Versao em https://github.com/$repo/releases/tag/v$Versao"
