; Instalador do Feital Voz (Inno Setup 6). Não rode direto: use montar.ps1, que monta a pasta "pacote" antes.
#define AppName "Feital Voz"
#define AppVersion "1.0.7"

[Setup]
AppId={{6F1E3B52-9C1A-4E7B-8B0E-FE17A1F0C0DE}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Feital Studio
DefaultDirName={localappdata}\Programs\Feital Voz
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
OutputDir=saida
OutputBaseFilename=Feital Voz - Instalador {#AppVersion}
SetupIconFile=..\feital-voz.ico
UninstallDisplayIcon={app}\feital-voz.ico
UninstallDisplayName={#AppName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na Área de Trabalho"; GroupDescription: "Atalhos:"

[Files]
Source: "pacote\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Feital Voz"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\abrir.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\feital-voz.ico"; Comment: "Formatar roteiros e gerar vozes"
Name: "{autodesktop}\Feital Voz"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\abrir.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\feital-voz.ico"; Comment: "Formatar roteiros e gerar vozes"; Tasks: desktopicon

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\abrir.vbs"""; Description: "Abrir o Feital Voz agora"; Flags: postinstall nowait skipifsilent

[UninstallRun]
; desliga o servidor do app antes de apagar os arquivos
Filename: "{sysnative}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\parar.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "ParaServidor"

[UninstallDelete]
; as chaves coladas saem junto; os projetos em Documentos\Feital Voz ficam
Type: files; Name: "{userappdata}\Feital Voz\config.json"
Type: dirifempty; Name: "{userappdata}\Feital Voz"

[Code]
// numa reinstalação/atualização, desliga o servidor antigo para poder trocar os arquivos
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Codigo: Integer; Script: String;
begin
  Script := ExpandConstant('{app}\parar.ps1');
  if FileExists(Script) then
    Exec(ExpandConstant('{sysnative}\WindowsPowerShell\v1.0\powershell.exe'), '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + Script + '"', '', SW_HIDE, ewWaitUntilTerminated, Codigo);
  Result := '';
end;
