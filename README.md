# Feital Voz

Aplicativo para Windows que **formata roteiros para voz** e **gera os áudios** pela [MiniMax](https://www.minimax.io) (e pela [ElevenLabs](https://elevenlabs.io), se você usar).

Você cola o roteiro, o app deixa o texto pronto para a voz ler bem (pontuação, números por extenso, sem reticências etc.), escolhe a voz e gera. Cada projeto vira uma pasta com o texto original, o texto pronto e todos os áudios gerados.

> Cada pessoa usa a **própria conta e as próprias chaves de API**. Os créditos gastos são da sua conta. O app roda só no seu computador: nada é enviado para servidores do Feital Studio.

---

## ⬇️ Baixar

**[Baixar o instalador (versão mais nova)](https://github.com/alerrandrofeital-svg/feital-voz/releases/latest/download/Feital-Voz-Instalador.exe)**

Esse link sempre baixa a versão mais recente. As versões anteriores ficam em [Releases](https://github.com/alerrandrofeital-svg/feital-voz/releases).

Requisitos: Windows 10 ou 11 (64 bits). Não precisa instalar mais nada: o app já vem com tudo o que usa.

---

## 1. Instalar

1. Abra o arquivo baixado (`Feital-Voz-Instalador.exe`).
2. O navegador ou o Windows podem avisar que o arquivo é pouco baixado ou que *"O Windows protegeu o computador"*. É porque o instalador não tem assinatura digital paga. Clique em **Manter** (no navegador) e depois em **Mais informações → Executar assim mesmo**.
3. Avance até o fim. **Não precisa ser administrador.**
4. O atalho **Feital Voz** aparece na Área de Trabalho e no Menu Iniciar. O app abre numa janela própria (usa o Microsoft Edge, que já vem no Windows).

## 2. Pegar a chave da MiniMax

1. Entre em [minimax.io](https://www.minimax.io) e faça login (ou crie a conta).
2. Vá em **API Platform → Account → API Keys**.
3. Clique em **Create new secret key**, dê um nome (ex.: *Feital Voz*) e **copie a chave**. Ela só aparece uma vez.
4. Para gerar áudio, a conta precisa ter saldo ou um pacote de áudio ativo.

**ElevenLabs (opcional):** em [elevenlabs.io](https://elevenlabs.io), clique no seu perfil → **API Keys → Create API Key**, com as permissões *Text to Speech*, *Voices* e *User*.

## 3. Colar a chave no app

1. Na primeira vez que abre, a tela de **Configurações** aparece sozinha (depois ela fica no botão ⚙, no canto de cima).
2. Cole a chave em **Chave da API** e clique em **Testar chave**. Testar não gasta crédito.
3. O **Group ID** normalmente fica vazio.
4. Clique em **Salvar**. As vozes da sua conta aparecem na lista.

As chaves ficam só no seu computador, em `%APPDATA%\Feital Voz\config.json`. Na tela aparece só o começo e o fim delas. **Nunca mande sua chave por mensagem.**

## 4. Lista de vozes com nome

Se alguém da equipe te mandar um arquivo **"Lista de vozes - Feital Voz.json"**, vá em **⚙ → Lista de vozes → Importar lista…** e escolha o arquivo. As vozes passam a aparecer com os nomes certos (isso vale para vozes da mesma conta da MiniMax). Importar **não apaga** nada: os nomes que você já deu continuam.

Para mandar a sua lista para alguém: **⚙ → Lista de vozes → Exportar**.

## 5. Atualizações automáticas

O app se atualiza sozinho. Com ele aberto e com internet, ele confere se há versão nova ao abrir e depois a cada 6 horas. Quando acha, baixa, confere o arquivo e reinicia **só quando você não estiver usando**. Aparece o aviso *"Feital Voz atualizado para a versão X"* com o botão **Recarregar agora**.

A versão instalada aparece no fim da tela de Configurações. Quem tem uma versão antiga sem atualização automática (1.0.4 ou anterior) só precisa instalar uma vez por cima pelo link acima: a chave e os projetos são mantidos.

## 6. Onde ficam os arquivos

- Projetos: `Documentos\Feital Voz\<nome do projeto>\` com `textos\`, `audios\` e `avatar\`.
- Dá para trocar a pasta em **⚙ → Pasta dos projetos**.
- O contador **"MiniMax: X pontos"** no topo conta só o que o app gerou. Clique nele para ajustar o tamanho do seu pacote e o dia em que ele renova.

## 7. Recursos extras (opcionais)

O app funciona sem eles. Em ⚙ Configurações aparece o que está ativo no seu PC.

| Recurso | Libera | Como instalar |
| --- | --- | --- |
| [FFmpeg](https://ffmpeg.org) | Clonar uma voz | No PowerShell: `winget install Gyan.FFmpeg`, depois reabra o app |
| [Ollama](https://ollama.com) | "Ligar frases" e "analisar avatar" (IA local) | Instalador do site |

## 8. Desinstalar

**Configurações do Windows → Aplicativos → Feital Voz → Desinstalar.** As chaves salvas são apagadas junto; os projetos em `Documentos\Feital Voz` continuam lá.

## Problemas comuns

- **"A MiniMax recusou a chave"**: copie a chave de novo, sem espaços, e teste outra vez.
- **"insufficient balance"**: a conta da MiniMax está sem saldo ou sem pacote.
- **O app não abre**: feche a janela, espere 5 segundos e abra de novo pelo atalho.
- **A chave "some" toda vez que abre**: veja se o arquivo `%APPDATA%\Feital Voz\config.json` existe. Se não existir, salve a chave de novo pela tela de Configurações.

---

## Para assistentes de IA (Claude e outros) que vão instalar ou dar suporte

Informações técnicas para quem está instalando o app no computador de alguém por linha de comando.

**Instalação silenciosa** (instalador Inno Setup, por usuário, sem administrador):

```powershell
Invoke-WebRequest https://github.com/alerrandrofeital-svg/feital-voz/releases/latest/download/Feital-Voz-Instalador.exe -OutFile "$env:TEMP\Feital-Voz-Instalador.exe"
Start-Process -Wait "$env:TEMP\Feital-Voz-Instalador.exe" -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART'
```

Desinstalação silenciosa: `"%LOCALAPPDATA%\Programs\Feital Voz\unins000.exe" /VERYSILENT`.

**Como o app funciona por dentro**

| Item | Onde / qual |
| --- | --- |
| Pasta do app | `%LOCALAPPDATA%\Programs\Feital Voz` (traz o próprio `node\node.exe`) |
| Servidor local | `server.mjs`, só em `127.0.0.1:3911` (versão instalada) |
| Abrir | `wscript "%LOCALAPPDATA%\Programs\Feital Voz\abrir.vbs"` — liga o servidor se preciso e abre o Edge em modo app |
| Parar | `powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\Programs\Feital Voz\parar.ps1"` |
| Configuração e chaves | `%APPDATA%\Feital Voz\config.json` (chaves `minimax`, `minimaxGrupo`, `elevenlabs`, `pasta`) |
| Log | `%APPDATA%\Feital Voz\log.txt` |
| Versão | `versao.txt` na pasta do app, ou `GET http://localhost:3911/api/atualizacao` |
| Estado da config | `GET http://localhost:3911/api/config` → `configData: -1` quer dizer que o servidor **não encontra** o `config.json` |

**Cuidados**

- **Nunca leia, mostre ou peça a chave de API no chat.** Quem cola a chave é a pessoa, na tela de Configurações do app.
- Se o seu ambiente roda comandos num *sandbox* que virtualiza `%APPDATA%` / `%LOCALAPPDATA%` (o Claude Code no Windows faz isso), um `config.json` criado por você pode **não ser visto** pelo app de verdade — o sintoma é a chave "voltar de fábrica" (`configData: -1`). Prefira que a pessoa salve a chave pela tela do app, ou escreva o arquivo por um terminal fora do sandbox.
- O atualizador troca só os arquivos do app (`server.mjs`, `public\`, etc.). Ele não mexe em `config.json`, nos projetos nem em `node\`.

**Como as atualizações são publicadas** (para quem mantém o app): cada versão é uma *release* `vX.Y.Z` com três arquivos — `atualizacao.zip` (código do app), `versao.json` (`versao`, `sha256`, `notas`) e `Feital-Voz-Instalador.exe`. O app lê `releases/latest/download/versao.json`, baixa o zip da tag correspondente, confere o SHA-256 e só então troca os arquivos. Para publicar: `instalador\publicar.ps1 -Versao X.Y.Z -Notas "o que mudou"` (precisa do [GitHub CLI](https://cli.github.com) logado e do Inno Setup 6).

---

Feito pelo **Feital Studio**.
