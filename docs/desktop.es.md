<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Aplicación de escritorio para Windows

[English](desktop.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

**DX Installer Wizard, by EUROPESIP** como aplicación de Windows (issue #61): un doble clic en lugar de `docker run`. Es
la misma página y el mismo motor que el instalador web, en una ventana propia.

![La aplicación de escritorio al arrancar: la misma página que el instalador web, nada de WSL](images/desktop-start.png)

## Qué se ejecuta dónde

| Parte | Dónde se ejecuta | Necesita |
|-------|------------------|----------|
| La página y la generación de la instalación (la carpeta `dx-install`, el zip, RUNBOOK.md, el guion de Word) | Dentro de la aplicación | Nada más (WebView2, incluido en Windows 10 y 11) |
| Crear un entorno en AWS, Azure, OVHcloud o Google Cloud (las pantallas *En la nube*) | El propio servidor del instalador y sus scripts de bash, iniciados cuando hacen falta **dentro de la distribución de WSL 2** de Windows | WSL 2 con una distribución de Linux (Ubuntu por defecto) |
| Ejecutar la instalación (`install.sh`) | Un terminal de WSL que abre la aplicación en la carpeta que guardaste | WSL 2, y un clúster accesible desde él |

**WSL solo hace falta para las dos últimas filas**, y la aplicación lo pide solo ahí (#82): no comprueba WSL al
arrancar y no muestra nada de WSL mientras generas la instalación. La aplicación **no instala nada en Windows por su
cuenta**. Cuando un paso necesita WSL y falta, ese paso muestra el comando (`wsl --install`, como administrador, y
reiniciar Windows), un botón **Comprobar de nuevo** y las alternativas. Ayuda › Acerca de muestra en una línea el estado
de las funciones de la nube.

## Instalar

1. Descarga `dx-installer-wizard-setup-windows-amd64.exe` de las
   [releases](https://github.com/europesip/hcl-dx-compose-installer/releases) (o el portable
   `dx-installer-wizard-windows-amd64.exe`).
2. Ejecútalo. Se instala solo para tu usuario, sin permisos de administrador, en
   `%LOCALAPPDATA%\Programs\DX Installer Wizard`, con acceso directo en el menú Inicio y una entrada en *Aplicaciones
   instaladas*. Si la aplicación está abierta, el setup (y el desinstalador) pide cerrarla, la cierra y sigue (#85).

La barra de menús y los diálogos nativos (*Guardar como*, *Ayuda › Buscar actualizaciones…*, *Acerca de*) siguen la
elección **EN / ES** de la página; mientras no eliges, la aplicación usa el idioma de Windows.

> Los ficheros de las releases están firmados con Authenticode: Windows muestra el editor **Europe SIP Communications,
> S.L.** (botón derecho › *Propiedades › Firmas digitales*). Un fichero sin esa firma no viene de EUROPESIP.

## Inicio, retomar y valores por defecto

- La aplicación siempre abre en el **Inicio**. Si un proceso quedó sin terminar, pregunta: **Continuar donde lo dejé**
  (con el proceso, el paso y la fecha) o **Ir al inicio**. En los dos casos tus respuestas se conservan: el Inicio
  muestra una tarjeta *Proceso sin terminar* para retomarlo después, y **Descartar** (pregunta antes) empieza uno nuevo.
- El **Inicio** está en todas las pantallas: el botón de la cabecera (y el logotipo), la ruta encima de cada pantalla y
  *Ver › Inicio* (Alt+Inicio) en la barra de menús. Ir al inicio nunca pierde tus respuestas.
- **Configuración › Valores por defecto / Nube**: los valores que usas siempre (registro de HCL, host de DX, contraseña
  de wpsadmin, clave de IA, credenciales de la nube) rellenan el paso 4 y las pantallas de la nube. Los secretos se
  guardan en el **Administrador de credenciales de Windows** de tu usuario, nunca en un fichero (ver
  [Valores por defecto](config-file.es.md#valores-por-defecto)).

![Al arrancar: continuar donde lo dejaste o ir al inicio](images/resume-home.png)

## Generar la instalación

Recorre la página como en el instalador web. En la página **Descarga**:

- Cada descarga (el zip, RUNBOOK.md, el guion de Word, los scripts de la nube, un kubeconfig) abre el diálogo
  **Guardar como** de Windows.
- **Guardar como carpeta…** descomprime `dx-install/` en la carpeta que elijas (nunca encima de un `dx-install` que ya
  exista).
- **Ejecutar install.sh en WSL** (o `prepare.sh` en el webinar) abre un terminal de WSL en esa carpeta. Déjalo abierto
  hasta que termine la instalación. WSL se comprueba al pulsarlo: sin WSL, la tarjeta explica cómo instalarlo y la
  alternativa, copiar `dx-install/` a una máquina Linux que llegue a tu clúster y ejecutar allí `./install.sh`.
  **Guardar como carpeta…** y todas las descargas funcionan sin WSL.

![Ejecutar install.sh en WSL en un Windows sin WSL: las instrucciones y la alternativa](images/desktop-run-no-wsl.png)

## Las funciones de la nube (WSL 2)

Las funciones de la nube se inician **cuando hacen falta**: abre una pantalla *En la nube* (AWS, Azure, OVHcloud o
Google Cloud), escribe las credenciales y pulsa **Comprobar**. Si aún no están en marcha, la aplicación las inicia
primero, con un breve mensaje de progreso (y *Detalles* con el registro), y después hace la comprobación. No hay un
botón aparte para iniciarlas. Se ejecutan en la distribución que usa la aplicación: la predeterminada si es WSL 2; si
no, la primera de WSL 2 (nunca la de Docker Desktop). Al iniciarlas:

1. escribe el paquete del servidor (`server/`, sus scripts de AWS, Azure, OVHcloud y Google Cloud) y lo copia en
   `~/.dx-installer-wizard/app/<versión>` dentro de la distribución;
2. instala las herramientas que falten en `~/.dx-installer-wizard/tools` (sin `sudo`): Node.js, kubectl, helm, eksctl,
   rosa, oc, el AWS CLI y el Google Cloud CLI (con `gke-gcloud-auth-plugin`), en las versiones de la imagen de
   contenedor y comprobadas con el SHA-256 de `desktop/wsl/tools.lock`. Una herramienta que ya esté en el PATH de la
   distribución se usa tal cual. La primera vez descarga unos 500 MB (unos 1,8 GB en disco); después arranca en segundos;
3. arranca el servidor en `127.0.0.1` con un puerto aleatorio y un token que solo conoce la aplicación, y las pantallas
   *En la nube* lo usan.

El **Azure CLI** no tiene una descarga de un solo fichero: va en un entorno virtual de Python, que necesita el paquete
`python3-venv`. **El Ubuntu 24.04 que instala WSL por defecto no lo trae**, e instalar un paquete necesita `sudo`, que la
aplicación nunca usa. Por eso, en la aplicación, la pantalla **En la nube: Azure** comprueba la distribución y, si no
están ni `az` ni `python3-venv`, muestra **Falta el Azure CLI en WSL** con:

- **Abrir un terminal de WSL para ejecutar: sudo apt-get install -y python3-venv**: se abre un terminal de WSL que
  ejecuta ese comando fijo (solo actualiza la lista de paquetes si el primer intento falla). Escribe allí tu contraseña
  de Linux (la que elegiste al crear tu usuario de WSL): la aplicación nunca la ve.
- **Comprobar de nuevo**: si ya está `python3-venv`, la aplicación (re)inicia las funciones de la nube, que instalan el
  Azure CLI en `~/.dx-installer-wizard/tools` (unos minutos, síguelo en el estado de las funciones de la nube, *Detalles*); la tarjeta desaparece
  cuando `az` responde.

Si falta WSL (no instalado, sin distribución o solo WSL 1), la pantalla de la nube lo dice nada más abrirse, con el
comando, **Comprobar de nuevo** y las alternativas: generar la instalación aquí y ejecutarla en una máquina Linux, o usar
el instalador web en Docker en una máquina con Docker (`docker run --rm -p 8080:8080
ghcr.io/europesip/hcl-dx-compose-installer`), que ya trae las funciones de la nube.

![Una pantalla de la nube en un Windows sin WSL](images/desktop-no-wsl.png)

En una distribución sin `apt-get`, la tarjeta pide instalar el módulo venv de Python (o el Azure CLI) con su gestor de
paquetes. `python3`, `ssh`, `curl` y `tar` vienen con Ubuntu.

![La pantalla de AWS: las funciones de la nube iniciadas por Comprobar](images/desktop-cloud-running.png)

El servidor se detiene al pulsar **Detener** (junto a *Funciones de la nube en marcha* en una pantalla de la nube) o al
cerrar la aplicación (la aplicación mantiene un fichero de latido;
sin él el servidor se para en 30 segundos, aunque la aplicación se haya matado). Si cierras la aplicación mientras se
crea o se borra un entorno, pregunta antes: pararlo a medias puede dejar recursos en la nube.

![La comprobación de AWS a través del servidor en WSL, con credenciales de prueba](images/desktop-aws-check.png)

Las credenciales que escribes en las pantallas de la nube van, como en la imagen de contenedor, solo al proceso de esa
comprobación o trabajo (dentro de WSL), nunca a disco ni a un registro. La página la sirve la propia aplicación en
`127.0.0.1` con una clave de sesión que solo tiene su ventana.

## Otras formas de ejecutarlo

La imagen de contenedor (Docker o Podman) sigue siendo la alternativa para quien la prefiera, también en Windows:
`docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer:<versión>` (ver
[Docker y Helm](deploy.es.md)). La comparación está en el README: *Formas de ejecutar el instalador*.

## Datos y desinstalación

| Qué | Dónde |
|-----|-------|
| La aplicación | `%LOCALAPPDATA%\Programs\DX Installer Wizard` (se desinstala desde *Aplicaciones instaladas*) |
| Su registro y el paquete del servidor | `%APPDATA%\dx-installer-wizard` (*Help › Show the log file*) |
| Herramientas, copia del servidor y ficheros de los trabajos (kubeconfig, claves de los entornos creados) | `~/.dx-installer-wizard` en la distribución de WSL |
| Tus respuestas en la página y los valores por defecto que no son secretos | El almacenamiento WebView2 de la aplicación (el origen `http://127.0.0.1:47861`) |
| Los valores por defecto secretos (CLI secret, contraseñas, claves de IA, credenciales de la nube) | Administrador de credenciales de Windows, *Credenciales de Windows* `dx-installer-wizard:defaults…` (**Configuración › Borrar todo** los elimina) |

Al desinstalar se conservan los datos. Para quitarlo todo: desinstala, borra `%APPDATA%\dx-installer-wizard` y, en
WSL, `rm -rf ~/.dx-installer-wizard` (antes borra los entornos de la nube que creaste: sus ficheros están ahí).

## Versión y actualizaciones

La versión está en el título de la ventana, el pie de la página y *Help › About*. Cada versión del instalador tiene la
misma versión para la imagen, el chart y la aplicación.

**La aplicación se actualiza sola**, como DX Transfer Studio:

1. Unos segundos después de arrancar, y con **Help › Check for updates…**, lee el `update.json` de la última release
   (`https://github.com/europesip/hcl-dx-compose-installer/releases/latest/download/update.json`). No envía nada más
   que la petición de ese fichero.
2. Si hay una versión más nueva, un aviso en la parte superior de la página lo dice: **Instalar y reiniciar**,
   **Notas de la versión** o **Más tarde** (hasta el próximo arranque). *Help › Check for updates…* también responde
   con un diálogo.
3. **Instalar y reiniciar** descarga el fichero de tu copia en `%APPDATA%\dx-installer-wizard\updates\<versión>` y
   **lo comprueba antes de ejecutar nada**: el tamaño y el **SHA-256** que indica `update.json`, y la **firma
   Authenticode**, que debe ser válida (cadena de confianza, no revocada, fichero sin cambios) y emitida a **Europe SIP
   Communications, S.L.** (el editor está fijado en la aplicación, nunca se toma del manifiesto). Cualquier diferencia
   detiene la actualización y el aviso dice por qué.
4. Después, en una copia instalada con el setup, ejecuta el nuevo setup en silencio encima (`/S /RELAUNCH`: misma
   carpeta, misma entrada del menú Inicio): la aplicación se cierra enseguida (y para su servidor de WSL), el setup espera a
   que termine, cerrándola tras unos segundos si hace falta, y la nueva versión arranca sola; en el `.exe` portable, sustituye el `.exe`
   (el anterior queda como `.exe.old` hasta el siguiente arranque) y lo arranca.

Tus datos se conservan: `%APPDATA%\dx-installer-wizard`, las respuestas de la página (mismo origen) y las herramientas
de WSL. Con trabajos de la nube en marcha la actualización espera (lo indica) a que terminen. Una versión de desarrollo
(con `-`) no comprueba nada; `DXI_UPDATE=off` desactiva la comprobación y `DXI_UPDATE_URL` lee otro manifiesto
(pruebas o una réplica de las releases; la firma se sigue exigiendo). Fuera de Windows, el modo navegador solo muestra
el aviso con el enlace a la release.

El pipeline de releases escribe `update.json` (`desktop/scripts/update-manifest.sh`) **después de firmar**, para que
sus resúmenes sean los de los ficheros firmados, y lo añade a la release del tag junto con el setup, el `.exe`
portable y `SHA256SUMS`.

**Microsoft Store**: la Store necesita una URL directa y con versión del paquete instalador, y las descargas de una
release de GitHub redirigen (302). Por eso el mismo job sube también el setup firmado, el `.exe` portable,
`update.json` y `SHA256SUMS` de cada tag al registro de paquetes genéricos del proyecto público de GitLab
`opensource/dx-installer-wizard` (secreto del repositorio `GITLAB_MIRROR_TOKEN`; sin él el paso solo avisa, como en los
forks), y comprueba que esta URL responde 200 sin redirección:

```text
https://gitlab.k3s.europesip.com/api/v4/projects/opensource%2Fdx-installer-wizard/packages/generic/dx-installer-wizard/<versión>/dx-installer-wizard-setup-windows-amd64.exe
```

## Compilarla

```bash
npm ci
desktop/scripts/prepare.sh       # npm run build + copia la página y el paquete del servidor en desktop/assets
cd desktop && scripts/build.sh   # dist/dx-installer-wizard-windows-amd64.exe y el binario de Linux en modo navegador
makensis -DVERSION=2.17.0 -DEXE=dist/dx-installer-wizard-windows-amd64.exe -DOUT=dist/dx-installer-wizard-setup-windows-amd64.exe "$PWD/build/windows/installer.nsi"
```

Go 1.26+ y Node.js 22+; sin cgo (Wails v3), así que la versión de Windows se compila desde Linux, como en el job
`desktop` de `.github/workflows/build.yml`. Fuera de Windows el binario funciona en modo navegador (`--browser`), con
las funciones de la nube en el bash local: útil para desarrollar. `test/desktop.e2e.mjs` prueba ese modo con diálogos
de prueba (`DXI_TEST_SAVE_DIR`).

**Firma**: `desktop/scripts/sign-windows.sh` (jsign, Azure Artifact Signing, perfil de certificado
`europesip-publictrust`, el mismo que DX Transfer Studio) firma el `.exe` y el instalador en las compilaciones de tags
cuando existen los secretos del repositorio `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` y `AZURE_CLIENT_SECRET`; sin ellos se
lo salta.
