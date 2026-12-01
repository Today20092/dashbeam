; Explorer context-menu registry cleanup for NSIS installers.
; The app registers the verb in HKCU at runtime; uninstallers must remove
; both HKCU and any leftover HKLM keys from older MSI builds.
; Safe to run during upgrades — the new build re-syncs from settings on launch.
; Also clears the pre-rename "Send with AltSendme" verb and MSI marker keys.

; Windows Firewall: allow inbound LAN traffic on Private networks so nearby
; peers connect directly instead of via relay. Needs elevation, so per-user
; (non-admin) installs skip it and rely on the in-app hint / troubleshooting doc.
; Rule name follows productName in tauri.conf.json (the one place to rename).

!macro NSIS_HOOK_POSTINSTALL
  UserInfo::GetAccountType
  Pop $0
  ${If} $0 == "Admin"
    DetailPrint "Adding Windows Firewall rule for Private networks..."
    ; Delete first so reinstalls and upgrades don't stack duplicate rules.
    nsExec::Exec 'netsh advfirewall firewall delete rule name="${PRODUCTNAME}" program="$INSTDIR\${MAINBINARYNAME}.exe"'
    Pop $0
    nsExec::Exec 'netsh advfirewall firewall add rule name="${PRODUCTNAME}" dir=in action=allow enable=yes profile=private protocol=UDP program="$INSTDIR\${MAINBINARYNAME}.exe"'
    Pop $0
    nsExec::Exec 'netsh advfirewall firewall add rule name="${PRODUCTNAME}" dir=in action=allow enable=yes profile=private protocol=TCP program="$INSTDIR\${MAINBINARYNAME}.exe"'
    Pop $0
  ${Else}
    DetailPrint "Per-user install: skipping Windows Firewall rule (needs administrator)."
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Fails harmlessly when not elevated or when no rule exists.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${PRODUCTNAME}" program="$INSTDIR\${MAINBINARYNAME}.exe"'
  Pop $0

  DetailPrint "Removing Explorer context menu entries..."

  DeleteRegKey HKCU "Software\Classes\*\shell\Send with DashBeam"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\Send with DashBeam"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Send with DashBeam"

  DeleteRegKey HKLM "Software\Classes\*\shell\Send with DashBeam"
  DeleteRegKey HKLM "Software\Classes\Directory\shell\Send with DashBeam"
  DeleteRegKey HKLM "Software\Classes\Directory\Background\shell\Send with DashBeam"

  DeleteRegKey HKCU "Software\Classes\*\shell\Send with AltSendme"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\Send with AltSendme"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Send with AltSendme"

  DeleteRegKey HKLM "Software\Classes\*\shell\Send with AltSendme"
  DeleteRegKey HKLM "Software\Classes\Directory\shell\Send with AltSendme"
  DeleteRegKey HKLM "Software\Classes\Directory\Background\shell\Send with AltSendme"

  ; Also clear via SHCTX in case install mode used a redirected hive.
  DeleteRegKey SHCTX "Software\Classes\*\shell\Send with DashBeam"
  DeleteRegKey SHCTX "Software\Classes\Directory\shell\Send with DashBeam"
  DeleteRegKey SHCTX "Software\Classes\Directory\Background\shell\Send with DashBeam"
  DeleteRegKey SHCTX "Software\Classes\*\shell\Send with AltSendme"
  DeleteRegKey SHCTX "Software\Classes\Directory\shell\Send with AltSendme"
  DeleteRegKey SHCTX "Software\Classes\Directory\Background\shell\Send with AltSendme"

  ; MSI component marker keys (current + pre-rename).
  DeleteRegKey HKLM "Software\n0des\DashBeam"
  DeleteRegKey HKLM "Software\n0des\AltSendme"
!macroend
