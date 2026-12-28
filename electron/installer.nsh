; Picked up by electron-builder from the build resources folder.
!include "WinVer.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef SPRING_LOG_DIR
  !define SPRING_LOG_DIR "$APPDATA\spring-club\logs"
!endif

; One dated line in install.log, in the profile of the person installing.
!macro springLog TEXT
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  SetShellVarContext current
  CreateDirectory "${SPRING_LOG_DIR}"
  ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6
  ClearErrors
  FileOpen $7 "${SPRING_LOG_DIR}\install.log" a
  ${IfNot} ${Errors}
    FileSeek $7 0 END
    FileWrite $7 "$2-$1-$0 $4:$5:$6 ${TEXT}$\r$\n"
    FileClose $7
  ${EndIf}
  !ifndef SPRING_TEST
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  !endif
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro customInit
  ${IfNot} ${AtLeastWin10}
    !insertmacro springLog "refused: this Windows is older than Windows 10"
    MessageBox MB_OK|MB_ICONSTOP "Spring Club Admin needs Windows 10 or newer." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  !insertmacro springLog "installer opened"
!macroend

; Start the bundled runtime and database library once, so that a file removed or
; blocked by antivirus is found now rather than on the first morning.
!macro customInstall
  !insertmacro springLog "installing into $INSTDIR"
  SetOutPath "$INSTDIR\resources\standalone"
  nsExec::ExecToStack `"$INSTDIR\resources\runtime\node.exe" -e "new (require(process.cwd() + '/node_modules/better-sqlite3'))(':memory:').close(); require.resolve(process.cwd() + '/server.js')"`
  Pop $R0
  Pop $R1
  SetOutPath $INSTDIR
  ${If} $R0 != 0
    !insertmacro springLog "FAILED self-check ($R0): $R1"
    MessageBox MB_OK|MB_ICONSTOP "Spring Club Admin was not installed correctly.$\r$\n$\r$\nRestart the PC and run this installer again. If it fails again, check whether antivirus removed a file.$\r$\n$\r$\nDetails: ${SPRING_LOG_DIR}\install.log" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  !insertmacro springLog "completed"
!macroend
