' Abre o Feital Voz como aplicativo: liga o servidor escondido (se precisar) e abre numa janela própria do Edge.
Set sh = CreateObject("WScript.Shell")
pasta = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
url = "http://localhost:3910"

Function ServidorLigado()
  On Error Resume Next
  Set http = CreateObject("MSXML2.XMLHTTP")
  http.Open "GET", url & "/api/projetos", False
  http.Send
  ServidorLigado = (Err.Number = 0 And http.Status = 200)
  On Error GoTo 0
End Function

If Not ServidorLigado() Then
  sh.CurrentDirectory = pasta
  sh.Run "node server.mjs", 0, False          ' 0 = sem janela
  For i = 1 To 20
    WScript.Sleep 250
    If ServidorLigado() Then Exit For
  Next
End If

sh.Run "msedge --app=" & url & " --window-size=1600,950", 1, False
