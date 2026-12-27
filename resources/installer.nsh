; MIL-LIN Agencia: ajustes do instalador (incluido automaticamente pelo electron-builder).
;
; As versoes ate a 2.1.1 instalavam, por engano, a pasta node_modules (com arquivos de compilacao do Android) dentro de
; resources\app.asar.unpacked. Alguns desses arquivos tem caminhos muito longos: na atualizacao, o desinstalador antigo
; tenta move-los para a pasta temporaria do Windows, passa do limite de 260 letras e desiste. A atualizacao parava com
; "falha ao desinstalar" e a versao antiga continuava instalada.
;
; Antes de o desinstalador antigo rodar, esta rotina apaga essa pasta (o programa nunca a usou). O "rd" do Windows
; lida com caminhos longos. Vale para instalacao so do usuario (HKCU) e para todos os usuarios (HKLM).
!macro milLinLimparPastaAntiga RAIZ
  ReadRegStr $R9 ${RAIZ} "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $R9 != ""
  ${andIf} ${FileExists} "$R9\resources\app.asar.unpacked\node_modules\*.*"
    nsExec::Exec `"$SYSDIR\cmd.exe" /c rd /s /q "$R9\resources\app.asar.unpacked\node_modules"`
    Pop $R8
  ${endif}
!macroend

!macro customInit
  !insertmacro milLinLimparPastaAntiga HKCU
  !insertmacro milLinLimparPastaAntiga HKLM
!macroend
