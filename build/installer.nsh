!macro customInstall
  ; Refresh Windows Explorer & Taskbar icon cache so updated HoverPad icon appears immediately
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Always clean up the hoverpad:// protocol handler on uninstall
    DeleteRegKey HKCU "Software\Classes\hoverpad"

    ; Ask the user whether to erase all local app data or keep it for future reinstalls
    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Do you also want to completely erase all local HoverPad data (login session, cached offline notes, preferences, and updates)?$\r$\n$\r$\nClick YES to permanently wipe all local data, or NO to keep your data if you reinstall HoverPad later." \
      /SD IDNO IDNO keep_user_data

      RMDir /r "$APPDATA\HoverPad"
      RMDir /r "$APPDATA\hoverpad"
      RMDir /r "$LOCALAPPDATA\HoverPad"
      RMDir /r "$LOCALAPPDATA\hoverpad-updater"

    keep_user_data:
  ${endIf}
!macroend
