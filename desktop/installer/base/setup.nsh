# The shared installer. An app adds it with "nsis.include", see README.md.
# electron-builder still makes the file, the shortcuts, the uninstaller and latest.yml. This changes three things:
#   1. our own window instead of the Windows one
#   2. the new version is unpacked beside the old one and swapped in, so a stop, a full disk or a crash leaves the old one working
#   3. unpacking uses every processor core
!define AK_DIR "${__FILEDIR__}"
!ifndef AK_BRAND
  !error "Define AK_BRAND: the folder with brand.txt"
!endif
!addplugindir /x86-unicode "${AK_DIR}\plugin"

!macro customHeader
  !ifndef ONE_CLICK
    !error "The shared installer needs nsis.oneClick: true"
  !endif
  !ifdef ZIP_COMPRESSION
    !error "The shared installer needs the normal 7z package, not compression: store"
  !endif
  Var /GLOBAL akWindow   ; 1 while our window is used
  !ifndef BUILD_UNINSTALLER
    Var /GLOBAL akReady  ; 1 once the new version is in its folder
  !endif
  !include "${AK_DIR}\hooks-early.nsh"
!macroend

!macro akBrandFiles
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\brand"
  File "${AK_BRAND}\brand.txt"
  File "${AK_BRAND}\title.ttf"
  File "${AK_BRAND}\text.ttf"
  File "${AK_BRAND}\strong.ttf"
  SetOutPath $PLUGINSDIR
!macroend

!macro preInit
  !ifndef BUILD_UNINSTALLER
    ${IfNot} ${Silent}
      AppSetup::Front
      Pop $0
      ${If} $0 == 1
        Quit
      ${EndIf}
    ${EndIf}
  !endif
!macroend

!macro customInit
  ${IfNot} ${Silent}
    !insertmacro akBrandFiles
    StrCpy $0 0
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      StrCpy $0 1
    ${EndIf}
    AppSetup::Open "$PLUGINSDIR\brand" $0
    Pop $akWindow
    ${If} $akWindow == 1
      SetSilent silent   ; nothing of the ordinary window from here on
    ${EndIf}
  ${EndIf}
!macroend

# Runs before the old version is touched.
!macro customCheckAppRunning
  !ifdef __UNINSTALL__
    AppSetup::CloseApp "$INSTDIR" 0
    Pop $0
  !else
    !include "${AK_DIR}\hooks-late.nsh"
    SetOutPath $PLUGINSDIR   ; let go of the app's folder
    StrCpy $0 0
    ${If} ${isUpdated}
      StrCpy $0 1
    ${EndIf}
    AppSetup::Install "$INSTDIR" "$EXEPATH" $0
    Pop $akReady
    ${If} $akReady == "ready"
      StrCpy $akReady 1
    ${ElseIf} $akReady == "other"
      AppSetup::CloseApp "$INSTDIR" $0
      Pop $0
    ${Else}
      AppSetup::Close
      SetOutPath $TEMP
      RMDir "$INSTDIR"       ; only when it is empty
      ${If} $akReady == "failed"
      ${AndIf} ${isForceRun}
      ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" ""   ; the version they had
      ${EndIf}
      SetErrorLevel 2
      Quit
    ${EndIf}
  !endif
!macroend

!macro customInstall
  ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    AppSetup::Fail
    AppSetup::Close
    DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegKey SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}"
    Delete "$newDesktopLink"
    Delete "$newStartMenuLink"
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    !ifdef APP_INSTALLER_STORE_FILE
      ${StdUtils.GetParentPath} $0 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"   ; the updater's download folder
      ${If} $0 != "$LOCALAPPDATA"
      ${AndIf} $0 != ""
        RMDir /r "$0"
      ${EndIf}
    !endif
    RMDir /r "$INSTDIR.new"
    RMDir /r "$INSTDIR.old"
    Delete "$INSTDIR.swap"
  ${EndIf}
!macroend

# The ordinary way only: the old version could not be removed. electron-builder shows a message here even in a
# silent update, where nobody is there to answer it. Ours speaks only when our window is open.
!macro akOldStays
  IfErrors 0 +2
  Return
  ${If} $akReady != 1
  ${AndIf} $R0 != 0
    AppSetup::Fail
    AppSetup::Close
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend
!macro customUnInstallCheck
  !insertmacro akOldStays
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro akOldStays
!macroend
