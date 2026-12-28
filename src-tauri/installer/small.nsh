; The small installer (tauri.small.json) holds no R. It asks whether to download R from its official site and to
; install it as a program of its own. Whatever happens to the download, the app is installed, and it has a button
; that tries again. The words are in Arabic.nsh and English.nsh.

!include "${TAURIDIR}\installer\hooks.nsh"
!include nsDialogs.nsh

Var RHere     ; 1 when this computer has an R that the app can use
Var RWanted   ; 1 when the person wants R from here
Var RCheckbox
Var RAnswer
Var RComes    ; 1 when the R that stands aside goes to the folder of this installation
Var ROld      ; the folder of the app that was here before
Var RStays    ; 1 when the R that stands aside must not be removed: something failed

; Over an older version the installer proposes to remove that one first, and its uninstaller takes the R of a full
; installer along. So this R stands aside under another name from the first page until the files are copied.
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE SetRAside   ; the first page, Welcome, takes it
!define MUI_CUSTOMFUNCTION_GUIINIT SetRAsidePassive

; Sets RHere when the R that is written in one part of the registry is there and new enough.
!macro LookForR ROOT VIEW
  SetRegView ${VIEW}
  ReadRegStr $R0 ${ROOT} "Software\R-core\R" "InstallPath"
  ReadRegStr $R1 ${ROOT} "Software\R-core\R" "Current Version"
  ; Takes the first number of "4.6.2". The app needs R 4 or newer.
  IntOp $R1 $R1 + 0
  ${If} $R0 != ""
  ${AndIf} $R1 >= 4
  ${AndIf} ${FileExists} "$R0\bin\Rscript.exe"
    StrCpy $RHere 1
  ${EndIf}
!macroend

; The page stands before the page that copies the files. Tauri has no place for it, so it comes with that one.
!macroundef MUI_PAGE_INSTFILES
!macro MUI_PAGE_INSTFILES
  Page custom PageR PageLeaveR
  !insertmacro MUI_PAGE_INIT
  !insertmacro MUI_PAGEDECLARATION_INSTFILES

  Function SetRAside
    ${If} $ROld == ""
      Call GetPreviousInstallLocation
      StrCpy $ROld $PreviousInstallDir
      ; Not written there any more after a setup that was broken off.
      ${If} $ROld == ""
        StrCpy $ROld $INSTDIR
        StrCpy $RStays 1
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$ROld\r-runtime\ABOUT.txt"
      ${If} ${FileExists} "$ROld\${R_ASIDE}\ABOUT.txt"
        RMDir /r "$ROld\${R_ASIDE}"
      ${EndIf}
      Rename "$ROld\r-runtime" "$ROld\${R_ASIDE}"
    ${EndIf}
  FunctionEnd

  ; Without pages (/P) there is no first page to leave.
  Function SetRAsidePassive
    ${If} $PassiveMode = 1
      Call SetRAside
    ${EndIf}
  FunctionEnd

  Function .onInstFailed
    StrCpy $RStays 1
  FunctionEnd

  ; The end, also when the person stops half-way. Whatever still stands aside did not go to a new folder.
  Function .onGUIEnd
    ${If} $ROld == ""
    ${OrIfNot} ${FileExists} "$ROld\${R_ASIDE}\ABOUT.txt"
      Return
    ${EndIf}
    ${If} $RStays = 1
    ${OrIf} ${FileExists} "$ROld\${MAINBINARYNAME}.exe"
      Rename "$ROld\${R_ASIDE}" "$ROld\r-runtime"
    ${Else}
      ; The person had the app removed, and wanted none in its place.
      RMDir /r "$ROld\${R_ASIDE}"
      RMDir "$ROld"
    ${EndIf}
  FunctionEnd

  ; It comes along when its app is gone, or stood in the same folder. Otherwise it stays with its app.
  Function FindRAside
    StrCpy $RComes 0
    ${If} $ROld != ""
    ${AndIf} ${FileExists} "$ROld\${R_ASIDE}\bin\Rscript.exe"
      ${If} $ROld == $INSTDIR
      ${OrIfNot} ${FileExists} "$ROld\${MAINBINARYNAME}.exe"
        StrCpy $RComes 1
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function FindR
    Push $R0
    Push $R1
    StrCpy $RHere 0
    !insertmacro LookForR HKCU 64
    !insertmacro LookForR HKLM 64
    !insertmacro LookForR HKCU 32
    !insertmacro LookForR HKLM 32
    ; As the installer has it everywhere else.
    !insertmacro SetContext
    ; The R of a full installer that was here before.
    Call FindRAside
    ${If} ${FileExists} "$INSTDIR\r-runtime\bin\Rscript.exe"
    ${OrIf} $RComes = 1
      StrCpy $RHere 1
    ${EndIf}
    Pop $R1
    Pop $R0
  FunctionEnd

  Function PageR
    ${If} $PassiveMode = 1
      Abort
    ${EndIf}
    Call FindR
    ${If} $RHere = 1
      StrCpy $RWanted 0
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(rTitle)" "$(rSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    nsDialogs::SetRTL $(^RTL)
    ${NSD_CreateLabel} 0 0 100% 44u "$(rWhy)"
    Pop $0
    ${NSD_CreateCheckbox} 0 50u 100% 12u "$(rGet)"
    Pop $RCheckbox
    ${If} $RWanted != 0
      ${NSD_Check} $RCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 0 70u 100% 44u "$(rLater)"
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function PageLeaveR
    ${NSD_GetState} $RCheckbox $RWanted
  FunctionEnd
!macroend

; An R that an earlier full installer brought stays, because nothing here takes its place.
!macroundef NSIS_HOOK_PREINSTALL
!macro NSIS_HOOK_PREINSTALL
  ; Without pages nothing was put aside, but a setup that was broken off may have left it there.
  ${If} $ROld == ""
    StrCpy $ROld $INSTDIR
  ${EndIf}
  Call FindRAside
  ${If} $RComes = 1
  ${AndIfNot} ${FileExists} "$INSTDIR\r-runtime\*.*"
    ClearErrors
    Rename "$ROld\${R_ASIDE}" "$INSTDIR\r-runtime"
    ; The person chose a folder on another disk.
    ${If} ${Errors}
      CopyFiles /SILENT "$ROld\${R_ASIDE}" "$INSTDIR\r-runtime"
      ; Counted, because CopyFiles does not always say that something is missing.
      ${GetSize} "$ROld\${R_ASIDE}" "/S=0B" $R0 $R1 $R2
      ${GetSize} "$INSTDIR\r-runtime" "/S=0B" $R3 $R4 $R5
      ${If} "$R0 $R1 $R2" != "$R3 $R4 $R5"
        ; No room, for example. Half an R is worse than none: the app would try to use it.
        RMDir /r "$INSTDIR\r-runtime"
        StrCpy $RAnswer "no room"
        StrCpy $RStays 1
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; The page about R was left out, because there was one.
  ${If} $RAnswer == "no room"
  ${AndIf} $PassiveMode <> 1
    MessageBox MB_OK|MB_ICONINFORMATION "$(rDisk)" /SD IDOK
  ${EndIf}
  ; Without pages nobody was asked, and the app has a button for it.
  ${If} ${Silent}
  ${OrIf} $PassiveMode = 1
    StrCpy $RWanted 0
  ${EndIf}
  ${If} $RWanted = 1
    ; How far the download is stands among the details.
    SetDetailsView show
    ${Do}
      DetailPrint "$(rGetting)"
      SetDetailsPrint listonly
      ; Beside the installer may lie the installer of R, brought from another computer. The dot keeps a final \ from hiding the ".
      nsExec::ExecToLog '"$INSTDIR\${MAINBINARYNAME}.exe" --get-r "$EXEDIR\."'
      Pop $RAnswer
      SetDetailsPrint both
      ${If} $RAnswer == 0
        DetailPrint "$(rReady)"
        ${Break}
      ${EndIf}
      ; The numbers are those of Problem in crates/get_r.
      ${If} $RAnswer == 11
        StrCpy $RAnswer "$(rOffline)"
      ${ElseIf} $RAnswer == 12
        StrCpy $RAnswer "$(rRefused)"
      ${ElseIf} $RAnswer == 13
        StrCpy $RAnswer "$(rWrongFile)"
      ${ElseIf} $RAnswer == 14
        StrCpy $RAnswer "$(rDisk)"
      ${ElseIf} $RAnswer == 18
        StrCpy $RAnswer "$(rSlow)"
      ${Else}
        StrCpy $RAnswer "$(rNotInstalled)"
      ${EndIf}
      DetailPrint "$RAnswer"
      MessageBox MB_YESNO|MB_ICONINFORMATION "$RAnswer$\n$\n$(rAgain)" /SD IDNO IDYES +2
      ${Break}
    ${Loop}
  ${EndIf}
!macroend

; The list of files of this installer does not name the R of a full one.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} ${FileExists} "$INSTDIR\r-runtime\ABOUT.txt"
    RMDir /r "$INSTDIR\r-runtime"
    RMDir "$INSTDIR"
  ${EndIf}
!macroend
