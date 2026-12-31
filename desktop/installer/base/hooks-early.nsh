# Replaces small pieces of electron-builder's own script. If electron-builder renames one, the build stops here
# instead of making an installer that half works.
!macro akMust NAME
  !ifmacrondef ${NAME}
    !error "electron-builder changed: ${NAME} is gone. Read installer/base/README.md, Moving to a newer electron-builder."
  !endif
!macroend
!insertmacro akMust LogSetMacro
!insertmacro akMust quitSuccess

# The first line of un.onInit: ask in our own window, before the ordinary question.
!macroundef LogSetMacro
!macro LogSetMacro SETTING
  !ifdef __UNINSTALL__
    ${IfNot} ${Silent}
      !insertmacro akBrandFiles
      AppSetup::Open "$PLUGINSDIR\brand" 0
      Pop $akWindow
      ${If} $akWindow == 1
        AppSetup::Remove
        Pop $0
        ${If} $0 != "yes"
          AppSetup::Close
          SetOutPath $TEMP   ; let go of our own folder, so it can be deleted
          SetErrorLevel 1
          Quit
        ${EndIf}
        AppSetup::Removing
        SetSilent silent
      ${EndIf}
    ${EndIf}
  !endif
!macroend

# The last line of installing and of removing.
!macroundef quitSuccess
!macro quitSuccess
  !ifdef __UNINSTALL__
    ${If} $akWindow == 1
      StrCpy $0 1
      ${If} ${FileExists} "$INSTDIR\*.*"
        StrCpy $0 0
      ${EndIf}
      AppSetup::Removed $0
      AppSetup::Close
      SetOutPath $TEMP
    ${EndIf}
  !else
    !ifndef BUILD_UNINSTALLER
      ${If} $akWindow == 1
        AppSetup::Opening
        ${IfNot} ${isForceRun}
          ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
        ${EndIf}
        AppSetup::Opened "$INSTDIR"
        AppSetup::Close
      ${EndIf}
      AppSetup::Clean "$INSTDIR"
    !endif
  !endif
  SetErrorLevel 0
  Quit
!macroend
