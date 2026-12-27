; What the installer does besides copying files. Tauri calls these macros by their names.

; Where small.nsh puts the R of an earlier installer while it works. It stays there only when the setup was broken off.
!define R_ASIDE "r-runtime-kept"

!macro NSIS_HOOK_PREINSTALL
  ; Each version of the app brings its own R, and files of an earlier one must not stay among them.
  ; scripts/r_runtime.py writes ABOUT.txt, so a folder of the person with this name is left alone.
  ${If} ${FileExists} "$INSTDIR\r-runtime\ABOUT.txt"
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
    RMDir /r "$INSTDIR\r-runtime"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\${R_ASIDE}\ABOUT.txt"
    RMDir /r "$INSTDIR\${R_ASIDE}"
  ${EndIf}
!macroend
