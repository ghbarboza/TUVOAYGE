' Duplo clique = liga tudo (se ainda nao estiver ligado) e abre o site no navegador.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
Set wmi = GetObject("winmgmts:\\.\root\cimv2")

Function Rodando(nome, trecho)
  Rodando = False
  For Each p In wmi.ExecQuery("Select CommandLine from Win32_Process Where Name='" & nome & "'")
    If Not IsNull(p.CommandLine) Then
      If InStr(LCase(p.CommandLine), LCase(trecho)) > 0 Then Rodando = True
    End If
  Next
End Function

If Not Rodando("node.exe", "server\index.js") Then
  sh.Run """" & pasta & "\iniciar-tuvoyage.bat" & """", 0, False
  WScript.Sleep 4000
End If
If Not Rodando("ngrok.exe", "ngrok") Then
  sh.Run "ngrok http --url=snooper-rubbing-idiom.ngrok-free.dev 3000", 0, False
  WScript.Sleep 3000
End If
sh.Run "http://localhost:3000"
