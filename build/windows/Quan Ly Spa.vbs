' Mo Quan ly Spa ma khong hien cua so den. Tat app: vao Thiet lap > Tat app.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "cmd /c """"" & dir & "\Quan Ly Spa.cmd"" an""", 0, False
