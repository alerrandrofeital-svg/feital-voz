' Feital Voz (versão instalada): liga o servidor escondido, se precisar, e abre numa janela própria do Edge.
Set sh = CreateObject("WScript.Shell")
pasta = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
url = "http://localhost:3911"
Dim resposta    ' texto do /api/config (preenchido por ServidorLigado)

Function ServidorLigado()
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")   ' sem cache (o XMLHTTP devolvia a resposta antiga)
  http.Open "GET", url & "/api/config?t=" & Timer, False
  http.Send
  ServidorLigado = (Err.Number = 0 And http.Status = 200)
  If ServidorLigado Then resposta = http.responseText
  On Error GoTo 0
End Function

' Servidor ligado mas "cego": não enxerga o config.json que existe (foi ligado de um ambiente isolado
' ou é de uma versão antiga). Sem isso o app abre sem as chaves, como se tivesse voltado de fábrica.
Function ServidorCego()
  arq = sh.ExpandEnvironmentStrings("%APPDATA%") & "\Feital Voz\config.json"
  ServidorCego = CreateObject("Scripting.FileSystemObject").FileExists(arq) And _
    (InStr(resposta, """configData"":-1") > 0 Or InStr(resposta, """configData""") = 0)
End Function

If ServidorLigado() Then
  If ServidorCego() Then
    sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -File """ & pasta & "\parar.ps1""", 0, True
    WScript.Sleep 500
  End If
End If

If Not ServidorLigado() Then
  sh.CurrentDirectory = pasta
  sh.Run """" & pasta & "\node\node.exe"" server.mjs", 0, False   ' 0 = sem janela
  For i = 1 To 60
    WScript.Sleep 250
    If ServidorLigado() Then Exit For
  Next
  If Not ServidorLigado() Then
    MsgBox "Não consegui ligar o Feital Voz. Feche e tente de novo; se continuar, reinicie o computador.", 48, "Feital Voz"
    WScript.Quit
  End If
End If

On Error Resume Next
sh.Run "msedge --app=" & url & " --window-size=1600,950", 1, False
If Err.Number <> 0 Then
  Err.Clear
  sh.Run url, 1, False        ' sem Edge: abre no navegador padrão
End If
