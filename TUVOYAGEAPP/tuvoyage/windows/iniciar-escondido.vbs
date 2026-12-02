' Inicia o tuvoyage em segundo plano, sem janela.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run """" & pasta & "\iniciar-tuvoyage.bat" & """", 0, False
