' Inicia o tuvoyage + o tunel do ngrok, ambos escondidos.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run """" & pasta & "\iniciar-tuvoyage.bat" & """", 0, False
WScript.Sleep 4000
sh.Run "ngrok http --url=snooper-rubbing-idiom.ngrok-free.dev 3000", 0, False
