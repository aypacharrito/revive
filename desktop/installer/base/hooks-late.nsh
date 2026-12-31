# Read inside the install section, after electron-builder's own pieces exist and before they are used.
!insertmacro akMust uninstallOldVersion
!insertmacro akMust compute_files_for_current_arch
!insertmacro akMust decompress

!macroundef uninstallOldVersion
!macro uninstallOldVersion ROOT_KEY
  ${If} $akReady == 1       ; already swapped
    ClearErrors
    StrCpy $R0 0
  ${Else}
    Push "${ROOT_KEY}"
    Call uninstallOldVersion
  ${EndIf}
!macroend

# The ordinary way, kept for a package our unpacker can't read.
!macroundef compute_files_for_current_arch
!macro compute_files_for_current_arch
  ${If} $akReady != 1
    !ifdef APP_ARM64
      ${If} $packageArch == "ARM64"
        !insertmacro arm64_app_files
      ${EndIf}
    !endif
    !ifdef APP_64
      ${If} $packageArch == "64"
        !insertmacro x64_app_files
      ${EndIf}
    !endif
    !ifdef APP_32
      ${If} $packageArch == "32"
        !insertmacro ia32_app_files
      ${EndIf}
    !endif
  ${EndIf}
!macroend
!macroundef decompress
!macro decompress
  ${If} $akReady != 1
    SetOutPath $INSTDIR
    Nsis7z::Extract "$PLUGINSDIR\app-$packageArch.7z"
  ${EndIf}
  SetOutPath $INSTDIR
!macroend
