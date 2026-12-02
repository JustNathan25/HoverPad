!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Full clean wipe of local HoverPad userData, cached sessions, offline notes, and OTA files
    RMDir /r "$APPDATA\HoverPad"
    RMDir /r "$APPDATA\hoverpad"
    RMDir /r "$LOCALAPPDATA\HoverPad"
    RMDir /r "$LOCALAPPDATA\hoverpad-updater"
    ; Remove hoverpad:// custom protocol registration
    DeleteRegKey HKCU "Software\Classes\hoverpad"
  ${endIf}
!macroend
