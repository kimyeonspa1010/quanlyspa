; Kịch bản đóng gói bản cài Windows (Inno Setup 6). GitHub Actions tự chạy file này.
#define AppVer GetEnv("APP_VERSION")
#if AppVer == ""
  #define AppVer "0.0.0"
#endif

[Setup]
AppId={{36A0DB22-C83D-5FFB-8267-FE86D2FA0949}
AppName=Quản lý Spa
AppVersion={#AppVer}
AppPublisher=Kim Yeon Beauty
VersionInfoVersion={#AppVer}
DefaultDirName={localappdata}\Programs\QuanLySpa
DefaultGroupName=Quản lý Spa
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=QuanLySpa-Setup-Windows
SetupIconFile=..\icon\app.ico
UninstallDisplayIcon={app}\app.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=force

[Tasks]
Name: "desktopicon"; Description: "Tạo biểu tượng ngoài màn hình (Desktop)"; GroupDescription: "Biểu tượng:"

[InstallDelete]
; Xoá giao diện / server cũ trước khi chép bản mới (dữ liệu nằm ở %APPDATA%\QuanLySpa nên không bị ảnh hưởng)
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\public"

[Files]
Source: "..\..\stage\win\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Quản lý Spa"; Filename: "{app}\Quan Ly Spa.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\app.ico"
Name: "{autodesktop}\Quản lý Spa"; Filename: "{app}\Quan Ly Spa.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\app.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\Quan Ly Spa.cmd"; Description: "Mở Quản lý Spa ngay"; Flags: postinstall nowait shellexec skipifsilent
