Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!ifndef RELEASE_VERSION
  !error "Define RELEASE_VERSION before compiling"
!endif
Name "Nanum LoL"
OutFile "..\dist\Nanum-LoL-${RELEASE_VERSION}-win-x64-setup.exe"
InstallDir "$PROGRAMFILES64\NanumSpace\Nanum LoL"
RequestExecutionLevel admin
BrandingText "NanumSpace"
VIProductVersion "${RELEASE_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "Nanum LoL"
VIAddVersionKey /LANG=1033 "FileDescription" "Nanum LoL Windows x64 Installer"
VIAddVersionKey /LANG=1033 "CompanyName" "NanumSpace"
VIAddVersionKey /LANG=1033 "FileVersion" "${RELEASE_VERSION}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${RELEASE_VERSION}"

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NanumLoL"
!define MUI_ICON "..\src\nanum-lol.ico"
!define MUI_UNICON "..\src\nanum-lol.ico"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Korean"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This installer requires 64-bit Windows."
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext all
  StrCpy $INSTDIR "$PROGRAMFILES64\NanumSpace\Nanum LoL"
FunctionEnd

Section "Nanum LoL"
  SetOutPath "$INSTDIR"
  File /r "..\dist\NanumLoL-win32-x64\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Nanum LoL"
  CreateShortCut "$SMPROGRAMS\Nanum LoL\Nanum LoL.lnk" "$INSTDIR\NanumLoL.exe"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "Nanum LoL"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${RELEASE_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "Publisher" "NanumSpace"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\NanumLoL.exe"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '$"$INSTDIR\Uninstall.exe$"'
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext all
  StrCpy $INSTDIR "$PROGRAMFILES64\NanumSpace\Nanum LoL"
FunctionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Nanum LoL\Nanum LoL.lnk"
  RMDir "$SMPROGRAMS\Nanum LoL"
  DeleteRegKey HKLM "${UNINSTALL_KEY}"
  RMDir /r "$INSTDIR"
SectionEnd
