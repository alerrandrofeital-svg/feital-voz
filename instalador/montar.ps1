# Monta o instalador do Feital Voz: copia SÓ o código do app (sem chaves, vozes, uso, presets nem projetos),
# junta o node.exe deste PC e compila com o Inno Setup. Resultado em instalador\saida\.
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$app = Split-Path $aqui -Parent
$pacote = Join-Path $aqui 'pacote'

if (Test-Path $pacote) { Remove-Item $pacote -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $pacote 'public'), (Join-Path $pacote 'node') | Out-Null

# lista fechada do que vai no pacote
foreach ($f in 'server.mjs', 'atualizador.mjs', 'docx.mjs', 'feital-voz.ico') { Copy-Item (Join-Path $app $f) $pacote }
foreach ($f in 'index.html', 'app.js', 'style.css', 'formatador.mjs', 'importador.mjs', 'presets-avatar.mjs') {
  Copy-Item (Join-Path $app "public\$f") (Join-Path $pacote 'public')
}
# a lista de vozes NÃO entra: o instalador e o pacote são públicos no GitHub.
# Quem usa a mesma conta da MiniMax recebe a lista pelo "Exportar lista" / "Importar lista…" (⚙).
# o .vbs precisa estar em ANSI para os acentos aparecerem
$vbs = Get-Content (Join-Path $aqui 'abrir.vbs') -Raw -Encoding UTF8
[IO.File]::WriteAllText((Join-Path $pacote 'abrir.vbs'), $vbs, [Text.Encoding]::GetEncoding(1252))
Copy-Item (Join-Path $aqui 'parar.ps1') $pacote
# versão (a mesma do feital-voz.iss) e onde procurar atualização (repositório do GitHub, em github.json)
$versao = ([regex]::Match((Get-Content (Join-Path $aqui 'feital-voz.iss') -Raw), '#define AppVersion "([^"]+)"')).Groups[1].Value
[IO.File]::WriteAllText((Join-Path $pacote 'versao.txt'), $versao)
$gh = Join-Path $aqui 'github.json'
if (Test-Path $gh) {
  $repo = (Get-Content $gh -Raw | ConvertFrom-Json).repo
  if ($repo) { [IO.File]::WriteAllText((Join-Path $pacote 'atualizacao.json'), "{ ""repo"": ""$repo"" }") }
}
Set-Content (Join-Path $pacote 'instalado.txt') 'Versão instalada: chaves em %APPDATA%\Feital Voz, projetos em Documentos\Feital Voz.' -Encoding UTF8
Copy-Item (Get-Command node).Source (Join-Path $pacote 'node\node.exe')
Copy-Item (Join-Path (Split-Path (Get-Command node).Source) 'LICENSE') (Join-Path $pacote 'node\LICENSE') -ErrorAction SilentlyContinue

# trava de segurança: nada pessoal pode ter entrado
$proibidos = Get-ChildItem $pacote -Recurse -Force | Where-Object { $_.Name -match '^\.env|vozes-minimax|vozes-padrao|uso-minimax|presets-avatar\.json|config\.json|^dados$|^projetos$' }
if ($proibidos) { throw "Arquivo pessoal no pacote: $($proibidos.FullName -join ', ')" }

$iscc = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
& $iscc /Q (Join-Path $aqui 'feital-voz.iss')
if ($LASTEXITCODE -ne 0) { throw "Inno Setup falhou ($LASTEXITCODE)" }
Get-ChildItem (Join-Path $aqui 'saida') | Select-Object Name, @{ n = 'MB'; e = { [math]::Round($_.Length / 1MB, 1) } }
