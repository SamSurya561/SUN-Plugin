; SUN Plugin - Inno Setup installer script
; Produces SUNPluginSetup.exe: the Premiere Pro extension, its helper programs
; (ffmpeg, yt-dlp) and the complete asset pack in one file.
;
; Installs to: %APPDATA%\Adobe\CEP\extensions\com.sun.plugin\
; Unpacks:     %USERPROFILE%\Documents\Sun Plugin\Library\   (bundled assets)
; Sets:        HKCU\Software\Adobe\CSXS.* PlayerDebugMode=1   (unsigned extension)

#define MyAppName "SUN Plugin"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "SUN Plugin"
#define ExtensionId "com.sun.plugin"

[Setup]
AppId={{B5F8C3D1-7E4A-4B9F-A2D6-1C3E5F8B9D2A}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={userappdata}\Adobe\CEP\extensions\{#ExtensionId}
DisableDirPage=yes
DisableProgramGroupPage=yes
OutputDir=Output
OutputBaseFilename=SUNPluginSetup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=sun-plugin.ico
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Uninstallable=yes
UninstallDisplayIcon={uninstallexe}
UninstallDisplayName={#MyAppName} for Premiere Pro

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
WelcomeLabel2=This installs {#MyAppName} v{#MyAppVersion} for Adobe Premiere Pro, together with its full asset pack (sound effects, overlays, transitions, elements, backgrounds and LUTs).%n%nThe assets are unpacked to Documents\Sun Plugin\Library.%n%nPlease close Premiere Pro before continuing. Afterwards open Window > Extensions > SUN Plugin.

[InstallDelete]
; Remove files from older versions so stale scripts never load.
Type: filesandordirs; Name: "{app}\src"
Type: filesandordirs; Name: "{app}\config"
Type: files; Name: "{app}\index-preview.json"
; The bundled pack is replaced as a whole. The user's own folders are untouched.
Type: filesandordirs; Name: "{userdocs}\Sun Plugin\Library"

[Files]
Source: "..\build\com.sun.plugin\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\pack\*"; DestDir: "{userdocs}\Sun Plugin\Library"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{userdocs}\Sun Plugin\My Assets"
Name: "{userdocs}\Sun Plugin\Renders"
Name: "{userdocs}\Sun Plugin\Guides"
Name: "{userdocs}\Sun Plugin\Downloads"

[Registry]
; Unsigned CEP extensions only load with PlayerDebugMode enabled.
Root: HKCU; Subkey: "Software\Adobe\CSXS.9";  ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.10"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.13"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"

[UninstallDelete]
; Only the extension is removed. Documents\Sun Plugin stays, because projects
; reference the assets, rendered text clips and downloads stored there.
Type: filesandordirs; Name: "{app}"
