# Historial de versiones

[English](CHANGELOG.md) · **Español**

Para volver a una versión anterior, ejecuta su imagen (`ghcr.io/europesip/hcl-dx-compose-installer:<versión>`) o su chart
(`helm upgrade dx-installer oci://ghcr.io/europesip/charts/hcl-dx-compose-installer --version <versión> --reuse-values`,
con `image.tag` en esa versión si la fijaste). Las opciones nuevas vienen desactivadas: sin ellas, la instalación generada
es la misma que en la 2.0.x.

## Sin publicar

### Cambiado

- **Web Engine en PostgreSQL**: los values de DX ponen ahora `<dominio>.DbType: postgresql` para los seis dominios en
  `dbDomainProperties` (sin contraseñas: siguen en el Secret). Con eso, el chart añade a la JVM del Web Engine el
  diccionario de OpenJPA para PostgreSQL, y `setup-postgres-dx.sql` ya no pone `standard_conforming_strings = off`
  (además rompía el `ESCAPE '\'` de los atajos de WCM). El Cluster de CloudNativePG ya no crea los cinco tablespaces
  del JCR (ninguna tabla los usa) y lleva `work_mem`, `maintenance_work_mem` y `checkpoint_completion_target`. Las
  instalaciones existentes siguen funcionando; para pasar una, mira la documentación (*Software de terceros*, PostgreSQL).

- **Usuarios, SSL y ajustes de PostgreSQL** (#104): el Web Engine usa ahora dos usuarios de PostgreSQL, `dxconfig`
  (usuario de configuración: dueño de `dx_core` y sus esquemas, DDL, la transferencia desde Derby y las tareas de DBA)
  y `dxruntime` (usuario de ejecución de los datasources, solo datos), cada uno con su Secret (`dx-pg-dxconfig`,
  `dx-pg-dxruntime`; en OpenBao `pg-dxconfig`, `pg-dxruntime`) en lugar de `dxuser`. `setup-postgres-dx.sql` da a los
  roles de ejecución acceso a las tablas que crea el usuario de configuración. El Cluster de CloudNativePG tiene un
  límite de memoria de 4Gi y los puntos de partida de ajuste de HCL (`shared_buffers` 1GB, `effective_cache_size` 3GB,
  `max_connections` 3000, `max_prepared_transactions` 100, `wal_level` replica). Las URL JDBC pasan a `?ssl=true`
  cuando el Web Engine es CF240 o posterior (CF239 sigue con `sslmode=verify-full`). Las instalaciones existentes
  conservan `dxuser`.

## 2.19.1 · 2026-12-01

### Cambiado

- **Instalación automática con tu propio nombre de host** (#96): se quita la opción de crear el registro DNS en Amazon
  Route 53 (el DNS de un cliente puede estar en cualquier sitio: Namecheap, register.com, el suyo propio…). El
  registro lo creas tú en tu proveedor de DNS mientras se instala DX: la página lo muestra en cuanto el entorno tiene
  su IP pública, y **la instalación ya no espera al DNS para instalar DX** (no lo necesita). El DNS solo se comprueba al
  final: con Let's Encrypt el instalador lo espera (hasta 15 min, después *Comprobar de nuevo* / *Terminar sin
  certificado*); sin certificado, solo avisa. Desaparece `ROUTE53_SERVER_CREDENTIALS`.

## 2.19.0 · 2026-12-01

### Añadido

- **Instalación automática de DX tras crear un entorno en la nube** (#96, opcional y desactivada por defecto):
  [docs/auto-install.es.md](docs/auto-install.es.md). En las pantallas de AWS, Azure, OVHcloud y Google Cloud,
  *Instalar DX automáticamente cuando el entorno esté listo*, con los motivos para preferir dos pasos. Sigues
  contestando el asistente mientras se crea el entorno; en el último paso el servidor del instalador espera al entorno,
  ejecuta `install.sh --yes` contra él y la página muestra cada paso con su estado, su tiempo y el log. Un paso que
  falla se puede reintentar desde ese paso; la carpeta con las respuestas se borra al terminar.
- **Nombre de host**: el nombre automático de nip.io, o tu propio nombre, con el registro DNS creado a mano (la página
  muestra la IP pública en cuanto el entorno la tiene y la instalación espera a que el nombre resuelva, con Continuar /
  Cancelar) o creado en **Amazon Route 53** (cualquier nube), y un certificado opcional de **Let's Encrypt**
  (cert-manager, HTTP-01).
- **Buscar mis entornos**: las pantallas de la nube listan los entornos de la cuenta, el proyecto o el grupo de
  recursos por su etiqueta `dx-installer` (solo lectura), más los creados desde esta app, cada uno con su botón Borrar,
  días después. El registro de Route 53 que creó el instalador se borra con su entorno.
- Servidor: `ROUTE53_SERVER_CREDENTIALS=true` usa las credenciales de AWS del servidor para Route 53;
  `DNS_WAIT_MINUTES` (30). Los scripts de creación escriben la IP pública en cuanto la tienen (`::ip::`).

## 2.18.3 · 2026-12-01

### Corregido

- **Preset básico con `IMAGE_PULL_SECRET` y sin otro registro** (#94): `install.sh` intentaba un `helm registry login hclcr.io`
  con los marcadores del correo y el secreto CLI de HCL, y descargaba el chart con `$RC` sin definir. Ahora el chart viene
  de hclcr.io con las credenciales de ese Secret, igual que con `altRegistry`. Encontrado al instalar un portal de prueba
  en una máquina de Google Cloud.

## 2.18.2 · 2026-11-29

### Añadido

- **Preparado para contribuciones de la comunidad (#91).** Nuevo [CONTRIBUTING.es.md](CONTRIBUTING.es.md) (inglés:
  [CONTRIBUTING.md](CONTRIBUTING.md)): preparación (Node 22 o posterior, Go para la aplicación de escritorio),
  `npm test`, compilación, golden test, pruebas de extremo a extremo de la interfaz y del escritorio, el flujo issue →
  especificación → pull request, commits, cabeceras SPDX, no subir nunca secretos, la regla del nombre de producto
  ("DX Installer Wizard, by EUROPESIP") y el aviso de marcas de HCL. Las contribuciones se aceptan con
  `AGPL-3.0-only` y el permiso de la sección 7 de NOTICE.
- **[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)** (Contributor Covenant 2.1, contacto info@europesip.com) y
  **[SECURITY.md](SECURITY.md)** (EN/ES): las vulnerabilidades se comunican en privado, con la comunicación privada
  de vulnerabilidades de GitHub o en info@europesip.com, nunca en una issue pública.
- README EN/ES: sección **Contribuir**. La plantilla de pull request, los formularios de issue y el selector de
  issues enlazan CONTRIBUTING y SECURITY.

### Licencia

- `LICENSE` es el texto oficial de la GNU AGPL-3.0, byte a byte (comprobado con
  https://www.gnu.org/licenses/agpl-3.0.txt), de modo que GitHub detecta la licencia como **AGPL-3.0**. La línea de
  copyright y el permiso adicional de la sección 7 (ficheros generados) siguen en NOTICE. Las condiciones de la
  licencia no cambian. El instalador en sí no cambia en esta versión.

## 2.18.1 · 2026-11-29

### Corregido

- **Configuración → Exportar ya no parece un paso que haya que ejecutar (#89).** Una frase encima del botón dice que,
  para usar estos valores en el asistente, solo necesitas **Descargar dx-installer-config.json** (y después
  *Importar*); la línea de comandos es solo para el modo headless (sin página: pipelines de CI, plantillas de Backstage,
  scripts). El comando pasa a una sección plegada **Avanzado: modo headless (línea de comandos)**, cerrada por defecto,
  con un enlace a la guía del modo headless. El mismo texto en la página web y en la aplicación de escritorio.
- **Un comando que funciona, y sin `npx`.** La pestaña mostraba un comando `npx` con el nombre de npm `dx-installer`, que falla: el paquete es
  privado y `dx-installer` no está en npm, y como ese nombre está libre cualquiera podría publicarlo, así que copiar el
  comando podría ejecutar código de terceros. Ahora muestra la imagen publicada, con la versión de la página:
  `docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work ghcr.io/europesip/hcl-dx-compose-installer:<versión> node /app/bin/dx-installer.mjs generate --answers dx-installer-config.json --out dx-install`
  (Podman rootless: añade `--userns=keep-id`), o `node bin/dx-installer.mjs generate …` desde un clon del tag (sin
  `npm install`). La guía del modo headless, la del fichero de configuración y los README usan los mismos comandos; un
  test unitario falla si `src/`, `docs/` o un README vuelven a mencionar el comando con npx.
- **URL de descarga para la Microsoft Store.** El job de la release sube además el setup firmado de Windows, el `.exe`
  portable, `update.json` y `SHA256SUMS` de cada tag al registro de paquetes público de GitLab
  (`opensource/dx-installer-wizard`) y comprueba que la URL con versión responde 200 sin redirección: la Store necesita
  una URL directa y las descargas de las releases de GitHub redirigen. Sin el secreto `GITLAB_MIRROR_TOKEN` (forks) el
  paso solo avisa.

## 2.18.0 · 2026-11-29

**Valores por defecto** en el diálogo Configuración (#83) y **el Inicio siempre a mano, con retomar al arrancar** (#87).

- **Valores por defecto.** El botón **Configuración** de la cabecera tiene ahora las pestañas *Valores por defecto*,
  *Nube*, *Exportar* e *Importar*. *Valores por defecto* guarda lo que pide el paso 4 (usuario y CLI secret del registro
  de HCL o tu propio repositorio, host de DX, contraseña de wpsadmin y usuarios de demo, proveedor y clave de IA, SOPS);
  *Nube*, los ajustes y credenciales de las pantallas de AWS, Azure, OVHcloud y Google Cloud. El paso 4 y las pantallas
  de la nube empiezan ya rellenos; un valor por defecto solo rellena lo que no has escrito. Las mismas comprobaciones
  que en las pantallas. Cuando una pantalla es distinta de tus valores por defecto ofrece **Guardar como valor por
  defecto** (nunca se sobrescriben sin avisar).
- **Dónde van los secretos.** Aplicación de escritorio: el **Administrador de credenciales de Windows** de tu usuario
  (`dx-installer-wizard:defaults…`, a través de la API local de la aplicación), nunca un fichero. Página web: solo la
  pestaña del navegador, salvo que marques **Recordar los secretos en este dispositivo** (almacenamiento del navegador
  en claro, con un aviso).
- **Exportar / importar** lleva los valores por defecto: en claro sin secretos (`defaults`), sus secretos solo dentro de
  `encryptedSecrets`. Al importar se añaden a tus valores por defecto. La línea de comandos ignora `defaults`.
- **Inicio en todas las pantallas.** Un botón Inicio en la cabecera (también el logotipo), una ruta encima de cada
  pantalla y *Ver › Inicio* (Alt+Inicio) en la barra de menús de la aplicación de escritorio. Ir al inicio conserva tus
  respuestas.
- **Retomar al arrancar.** La aplicación y la página abren en el Inicio; un proceso sin terminar se ofrece:
  **Continuar donde lo dejé** (proceso, paso y fecha) o **Ir al inicio**, y sigue pudiéndose retomar desde una tarjeta
  *Proceso sin terminar*. **Descartar** y *Empezar de nuevo* preguntan antes.

## 2.17.2 · 2026-11-29

Aplicación de escritorio: dos correcciones encontradas probando la 2.17.1 en Windows 11 (#85).

- **El setup cierra la aplicación abierta.** Ejecutar el setup con la aplicación abierta fallaba con *Error abriendo
  archivo para escritura: ...\dx-installer-wizard.exe* (Anular / Reintentar / Omitir): su paso de cierre usaba el
  PowerShell de 32 bits, que no ve la ruta de la aplicación de 64 bits. Ahora el setup y el desinstalador detectan la
  aplicación de la carpeta de instalación (su `.exe` está bloqueado), piden cerrarla (**Aceptar** la cierra, **Cancelar**
  sale), piden a su ventana que se cierre y la terminan tras unos segundos, y esperan a que el fichero quede libre;
  *Reintentar / Cancelar* si sigue abierta. En modo silencioso (la actualización integrada) esperan a la aplicación y la
  cierran solos.
- **La actualización integrada cierra antes la aplicación.** Tras arrancar el nuevo setup, la aplicación para su servidor
  de WSL y se cierra enseguida (y termina de todos modos a los 10 s); el setup espera a que haya terminado antes de
  copiar los ficheros. Si el setup no puede arrancar, la aplicación sigue abierta con el error.
- **La barra de menús y los diálogos nativos siguen el idioma de la página.** Archivo / Ver / Ayuda, *Acerca de*, todas
  las respuestas de *Buscar actualizaciones…*, la pregunta al cerrar con trabajos de la nube y los títulos de *Guardar
  como* y *Elige una carpeta* salen en inglés o español según la elección **EN / ES** de la página (la aplicación la
  guarda en `settings.json`); mientras no eliges, el idioma de Windows. *Ayuda › Documentación* abre la guía en español.

## 2.17.1 · 2026-11-29

Aplicación de escritorio: **las funciones de la nube (WSL) solo cuando un paso las necesita** (#82). Esta versión es
también la primera prueba real del actualizador integrado desde la 2.17.0.

- **Sin panel de WSL al arrancar.** El panel *Funciones de la nube (WSL 2)* con *Iniciar las funciones de la nube*
  desaparece de la parte de arriba de la página, y la aplicación ya no comprueba WSL al arrancar: para generar la
  instalación no hace falta nada más. Arriba solo quedan el aviso de versión nueva y las notas de lo guardado. Ayuda ›
  Acerca de muestra en una línea el estado de las funciones de la nube.
- **Las pantallas de la nube las inician al pulsar Comprobar.** En *En la nube: AWS / Azure / OVHcloud / Google Cloud*
  el formulario se muestra desde el principio; al pulsar **Comprobar**, si las funciones de la nube no están en marcha,
  la aplicación las inicia primero (un breve mensaje de progreso, *Detalles* con el registro) y después hace la
  comprobación. Sin botón aparte. Ahí, un discreto *Funciones de la nube en marcha en <distribución> (WSL 2)* con
  *Detener* sustituye al antiguo panel.
- **Sin WSL, el paso explica qué hacer.** Una pantalla de la nube muestra nada más abrirse el comando
  (`wsl --install`…), **Comprobar de nuevo** y las alternativas (generar la instalación y ejecutarla en una máquina
  Linux, o el instalador web en Docker). **Ejecutar install.sh en WSL** comprueba WSL al pulsarlo y ofrece lo mismo, con
  la alternativa de copiar `dx-install/` a una máquina Linux. **Guardar como carpeta…** y todas las descargas siguen
  funcionando sin WSL.
- La tarjeta de *python3-venv* de Azure (#76) sigue en la pantalla de Azure y reinicia las funciones de la nube de la
  misma forma.

Webinar · Laboratorios prácticos:

- **El vídeo de cada lab.** En la página de descarga, *Lo que va a ejecutar*, la fase 2 (la demo) muestra bajo cada
  etapa, de la 0 a la 5, un enlace **▶ Ver el vídeo del lab** a su vídeo de YouTube (en el navegador predeterminado en la
  aplicación de escritorio, en una pestaña nueva en la web). El guion del webinar (Word y PDF) lleva el mismo enlace en
  cada etapa. Las URL están junto a los demás enlaces del webinar en `src/webinar.js`.

## 2.17.0 · 2026-11-29

- **Los ficheros generados son tuyos:** permiso adicional (sección 7 de la AGPL-3.0) en NOTICE: los ficheros que genera el instalador (dx-install/, scripts, valores, RUNBOOK, exportaciones) se pueden usar y compartir en cualquier condición.


**Licencia: de MIT a AGPL-3.0-only** (#74). Desde esta versión todo el repositorio (página, motor, servidor, chart,
imagen, aplicación de escritorio, documentación) tiene licencia GNU Affero General Public License v3.0 only: `LICENSE`
lleva el texto oficial de la AGPL-3.0, `NOTICE` el copyright `Copyright (c) 2026 EUROPESIP (Europe SIP Communications,
S.L.)`, y todas las cabeceras SPDX, `package.json`, el chart (`artifacthub.io/license`), la etiqueta de la imagen, el
README, la documentación, el pie de la página y el aviso legal lo indican. **Las versiones hasta la 2.16.0 incluida
siguen con licencia MIT.** Usar el instalador para tus propias instalaciones no cambia; quien distribuya una versión
modificada, o la ofrezca a otros a través de la red, debe publicar su código fuente con la misma licencia. Las licencias
de terceros no cambian.

Aplicación de escritorio para Windows: **DX Installer Wizard, by EUROPESIP** (#61).

- **La página y la generación de la instalación se ejecutan dentro de la aplicación** (`desktop/`, Wails v3 como DX
  Transfer Studio): la misma página React y el mismo motor JS, servidos por la aplicación en `127.0.0.1` con una clave
  de sesión que solo tiene su ventana. Las descargas abren el *Guardar como* nativo; **Guardar como carpeta…**
  descomprime `dx-install/` en la carpeta que elijas; **Ejecutar install.sh en WSL** abre allí un terminal de WSL.
- **Funciones de la nube en WSL 2**: la aplicación detecta WSL (`wsl.exe --list --verbose`), muestra `wsl --install`
  si falta (no instala nada por su cuenta) y, con **Iniciar las funciones de la nube**, copia el paquete del servidor
  en `~/.dx-installer-wizard` de la distribución, instala allí sin `sudo` las herramientas que falten (Node.js,
  kubectl, helm, eksctl, rosa, oc, AWS CLI en las versiones de la imagen, SHA-256 en `desktop/wsl/tools.lock`; el
  Azure CLI con `python3-venv` si está) y ejecuta `server/index.mjs` en `127.0.0.1` con un token; `/api` va a él. Se
  detiene con **Detener**, al cerrar la aplicación o 30 s después de matarla (fichero de latido). Si se cierra con un
  trabajo de la nube en marcha, pregunta antes.
- `server/index.mjs`: nuevos `HOST` (dirección en la que escucha) y `API_TOKEN` (`X-DXI-Token` obligatorio en `/api`),
  opcionales; sin ellos nada cambia para la imagen y el chart.
- CI: nuevo job `desktop` (`.exe` de Windows compilado sin cgo, instalador NSIS por usuario, prueba en modo navegador
  `test/desktop.e2e.mjs`, firma Authenticode con Azure Artifact Signing en los tags si existen los secretos `AZURE_*`,
  ficheros añadidos a la release del tag). Docker/Podman sigue siendo la alternativa.
- README: **Formas de ejecutar el instalador** (aplicación de escritorio, Docker/Podman, Helm, headless) y
  [Aplicación de escritorio para Windows](docs/desktop.es.md).
- **Actualizaciones desde la aplicación** (#75), como en DX Transfer Studio: la aplicación lee el `update.json` de la
  última release al arrancar y con *Help › Check for updates…*, muestra un aviso (**Instalar y reiniciar**, **Notas de
  la versión**, **Más tarde**), descarga el fichero, comprueba su tamaño, su **SHA-256** y su **firma Authenticode de
  Europe SIP Communications, S.L.** (WinVerifyTrust y el firmante de la firma) antes de ejecutar el nuevo setup en
  silencio (`/S /RELAUNCH`, nueva opción de NSIS) o sustituir el `.exe` portable, y se reinicia. Los datos y las
  respuestas se conservan; con trabajos de la nube en marcha, espera. CI: `desktop/scripts/update-manifest.sh` escribe
  `update.json` después de firmar; en los tags el job crea la release si no existe (notas de este historial, marcada
  como la última) y le añade el setup, el `.exe` portable, `update.json` y `SHA256SUMS`.

- **Textos neutros para la nube de AWS.** *En la nube: AWS* y las preguntas frecuentes dicen ahora «Si prefieres la
  nube de AWS…» en lugar de hablar de gastar o pagar; la pregunta sobre AWS es ahora «¿Cómo elimino el entorno de AWS
  al terminar?». El aviso legal sobre la creación de infraestructura no cambia.
- **Textos en español del todo en español.** Las notas de PostgreSQL (página, RUNBOOK y guion de Word) dicen ahora
  «el script de tablas de HCL (versión preliminar)» en lugar del inglés «table script from HCL (early release)». El
  test golden contra el asistente congelado de los labs sigue en verde (compara los ficheros y comandos de los labs,
  no estas notas).
- **Aplicación de escritorio: el requisito python3-venv del Azure CLI** (#76). El Ubuntu 24.04 que instala WSL por
  defecto no trae `python3-venv`, así que el Azure CLI no se podía instalar sin `sudo` y la comprobación de Azure solo
  decía que faltaba `az`. Ahora la pantalla de Azure de la aplicación comprueba la distribución
  (`GET /api/desktop/azure/prereq`) y lo explica, con **Abrir un terminal de WSL para ejecutar: sudo apt-get install -y
  python3-venv** (un terminal de WSL con ese comando fijo: el usuario escribe allí su propia contraseña, la aplicación
  nunca la maneja) y **Comprobar de nuevo**, que (re)inicia las funciones de la nube para que instalen el Azure CLI.
  Mensaje más claro también en `desktop/wsl/setup-tools.sh`.

Destinos en Google Cloud: una VM de Compute Engine con k3s y GKE (#65).

- **En la nube: Google Cloud** (`env-gcp`), junto a AWS, Azure y OVHcloud: una **VM de Compute Engine**
  (n2-standard-16, Ubuntu 24.04, disco balanceado de 200 GB) con k3s, Longhorn y las StorageClasses `dx-deploy-rwo` /
  `dx-deploy-rwx`, o un clúster zonal de **GKE Standard** (2 × n2-standard-8) con Persistent Disk (RWO), un servidor
  NFS dentro del clúster sobre un disco de 150 GB (RWX; Filestore empieza en 1 TiB) y Traefik detrás de un balanceador
  público. Estimación del precio en EUR (europe-southwest1, Madrid), regiones europeas y la cuota de vCPU libre de la
  región tras *Comprobar*.
- Todo en **un proyecto que ya existe**, con el nombre `dx-installer-<nombre>` y la etiqueta `dx-installer=<nombre>`,
  en una red VPC propia: SSH y la API de Kubernetes (regla de cortafuegos / master authorized networks) solo desde tu
  IP y la del instalador; los scripts de borrado eliminan solo eso y comprueban que no queda nada.
- **Acceso:** una clave de cuenta de servicio pegada o cargada en la página (se activa en una configuración de gcloud
  propia del trabajo, nunca se guarda y se enmascara en el registro), o el login de gcloud del propio servidor con
  `GCP_CLI_LOGIN=true`. Las organizaciones que bloquean la creación de claves
  (`iam.managed.disableServiceAccountKeyCreation`) y las alternativas se explican en
  [Entornos en Google Cloud](docs/gcp.es.md).
- El kubeconfig de GKE lleva el token de una cuenta de servicio `cluster-admin`: funciona sin gcloud.
- Servidor: tipos `gcp-vm` / `gke`, `POST /api/gcp/check`, `GET /api/gcp/scripts.zip`, `/api/info` → `gcp`, `gcpCli`,
  `GCP_ENABLED=false`; valor del chart `gcp.enabled`. Imagen: el Google Cloud CLI 594.0.1 (reducido, Python del
  sistema) con `gke-gcloud-auth-plugin`. Aplicación de escritorio: gcloud en las herramientas de WSL. Modo sin
  interfaz: `envSource: "gcp"`, `gcpKind: "vm" | "gke"`.

## 2.16.0 · 2026-11-29

Exportar e importar la configuración (#66).

- **Configuración › Exportar / Importar** (cabecera de la página): las respuestas en `dx-installer-config.json`, en el
  formato de respuestas del modo headless (`schemaVersion` 1, solo los valores distintos de los de por defecto), así
  que el mismo fichero sirve en la página y con `dx-installer generate --answers`. Los ajustes de las pantallas de la
  nube van en `cloud` (región y nombre en AWS, grupo de recursos y nombre en Azure, proyecto, región y nombre en
  OVHcloud), nunca sus credenciales. Sin secretos por defecto: se puede compartir y subir a Git.
- **Secretos solo si se piden, cifrados con una frase de paso** en el navegador (WebCrypto: PBKDF2-SHA256 con 600 000
  iteraciones y sal aleatoria, AES-256-GCM con IV aleatorio, `encryptedSecrets.formatVersion` 1): registro de HCL,
  claves de IA, contraseñas, la clave privada TLS y las credenciales de la nube escritas en la sesión; nunca en texto
  plano. La CLI ignora `encryptedSecrets` con un aviso.
- **Importar** arrastrando el fichero o eligiéndolo: se comprueba con el esquema de respuestas, la frase de paso solo
  se pide si el fichero tiene secretos (una incorrecta da un error claro; también se puede importar sin ellos) y se
  ve la lista de cambios antes de aplicar. Nuevos `src/answers.js` (el esquema y sus comprobaciones, compartidos por
  la página y el modo headless) y `src/config-file.js`. Ver [Exportar e importar la configuración](docs/config-file.es.md).

OVHcloud Public Cloud como destino de infraestructura, junto a AWS y Azure (#64).

- **Instancia de OVHcloud (k3s) y OVHcloud Managed Kubernetes (MKS).** *Crea un entorno* › *En la nube: OVHcloud*:
  una instancia de Public Cloud con k3s, Longhorn y las StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (el
  equivalente de EC2 y de la VM de Azure, b3-64 por defecto), o un clúster MKS (plan gratuito, 2 × b3-32) con Cinder
  (`dx-deploy-rwo`), un servidor NFS sobre un volumen Cinder (`dx-deploy-rwx`, provisionador nfs-ganesha) y Traefik
  detrás de un Public Cloud Load Balancer. Estimación de precio en EUR (catálogo público de OVHcloud), regiones
  europeas del proyecto (DE1 por defecto), log en directo, kubeconfig que funciona desde fuera, borrado desde la
  página. Scripts en `server/ovh/` (`instance-create.sh`, `instance-destroy.sh`, `mks-create.sh`, `mks-destroy.sh`),
  también desde un terminal con `~/.ovh.conf`. Ver [Entornos en OVHcloud](docs/ovh.es.md).
- **Un proyecto, nombres en lugar de etiquetas.** Todo va en un proyecto de Public Cloud y se llama
  `dx-installer-<nombre>` (también el grupo de nodos de MKS, así sus nodos llevan ese nombre; el balanceador y los
  volúmenes que crea el clúster llevan el id del clúster); los scripts de borrado eliminan solo lo que lleva exactamente esos nombres, así que
  se puede usar un proyecto con otras máquinas. El grupo de seguridad de la instancia permite SSH y la API de
  Kubernetes solo desde tu IP y la del instalador (se crea con un usuario temporal de OpenStack del proyecto, que se
  borra al terminar el script); la API de MKS usa restricciones de IP.
- **Credenciales.** Una application key, un secret y una consumer key de la API (limitadas a `/cloud/project/<id>/*`)
  y el id del proyecto, escritos en la página (enmascarados en el log, nunca guardados) o, solo si el servidor se
  arranca con `OVH_CONF_LOGIN=true`, el `~/.ovh.conf` del propio servidor. El cliente de la API `server/ovh/ovh.py`
  solo usa la biblioteca estándar de Python: ninguna herramienta nueva en la imagen. Nuevos endpoints del servidor
  `/api/ovh/check` y `/api/ovh/scripts.zip`; `OVH_ENABLED=false` (chart `ovh.enabled=false`) oculta las funciones de
  OVHcloud.
- **Nube soberana europea.** La tarjeta de OVHcloud y su pantalla llevan la insignia *Nube soberana europea* (con la
  bandera de la UE) con su motivo: una empresa europea, centros de datos en la UE, no sujeta a la CLOUD Act de EE. UU.
- Probado en OVHcloud, DE1: instancia y MKS creados y borrados con los scripts y desde la página, sin nada llamado
  `dx-installer-*` en el proyecto después.

El despliegue Webinar como laboratorios prácticos (#68):

- **Webinar · Laboratorios prácticos (12 nov 2026).** El despliegue (antes *Webinar · Showroom*) dice que reproduce el
  webinar de HCL «Deploy HCL DX Compose in Minutes» de ese día para practicar sus laboratorios, y enlaza el webinar
  oficial de HCL y la lista de reproducción de EUROPESIP «Deploy HCL DX Compose in Minutes: Hands-On Labs by
  EUROPESIP», con cada laboratorio en un vídeo (en ella se irán añadiendo vídeos nuevos de funciones avanzadas que no
  se ven en el webinar, por ejemplo HCL DX Leap o Foundry). Los mismos enlaces en la primera página del guion del
  webinar (Word y PDF) y en sus referencias, y una sección «Webinar y laboratorios» en el README y en el índice de la
  documentación (el enlace al showroom se mantiene).

Correcciones de la versión:

- Los textos del producto (README, documentación, página) dicen que el código es público y **de código abierto**
  (MIT); la opción local con WSL2 dice «sin cuenta en la nube», y *Crea un entorno* dice que en tu máquina usa tus
  propios recursos y que en la nube el proveedor factura lo que crees.
- Capturas nuevas (README, documentación, y las imágenes de bienvenida y despliegue del guion del webinar en Word y
  PDF) con el nombre actual *DX Installer Wizard, by EuropeSIP* y el botón *Configuración*, en inglés y en español.

## 2.15.0 · 2026-11-29

Microsoft Azure como destino de infraestructura, junto a AWS (#62).

- **VM de Azure (k3s) y Azure AKS.** *Crea un entorno* › *En la nube: Azure*: una máquina virtual con k3s, Longhorn y
  las StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx` (el equivalente de EC2, Standard_D16s_v7 por defecto), o un
  clúster de Azure Kubernetes Service con Azure Disk (`dx-deploy-rwo`), Azure Files NFS (`dx-deploy-rwx`) y Traefik
  detrás de un balanceador público (el equivalente de EKS, 2 × Standard_D8s_v7). Estimación de precio (West Europe), log
  en directo, kubeconfig que funciona desde fuera y borrado desde la página. Scripts en `server/azure/`
  (`vm-create.sh`, `vm-destroy.sh`, `aks-create.sh`, `aks-destroy.sh`), que también se usan desde un terminal con
  `az login`. Ver [Entornos de Azure](docs/azure.es.md).
- **Un grupo de recursos, mínimo privilegio.** Todo va en un grupo de recursos que ya existe y lleva la etiqueta
  `dx-installer=<nombre>`: basta una entidad de servicio con el rol Contributor sobre ese grupo. El grupo de seguridad de
  red de la VM solo permite el SSH y la API de Kubernetes desde tu IP y la del instalador; la API de AKS usa rangos de IP
  autorizados. AKS guarda sus nodos, discos y balanceador en un grupo de recursos de nodos con el nombre del entorno,
  que se borra con el clúster.
- **Acceso.** Una entidad de servicio escrita en la página (enmascarada en el log; el Azure CLI guarda el acceso de ese
  trabajo en una carpeta propia que se borra al terminar) o, solo si el servidor se arranca con `AZURE_CLI_LOGIN=true`,
  el `az login` del propio servidor. Nuevos endpoints `/api/azure/check` y `/api/azure/scripts.zip`;
  `AZURE_ENABLED=false` (en el chart `azure.enabled=false`) oculta las funciones de Azure; la NetworkPolicy permite la
  salida cuando AWS o Azure están activos.
- **Imagen:** el Azure CLI 2.93.0 (repositorio de paquetes de Microsoft, fijado con `AZURE_CLI_VERSION`).
- **Corrección, headless:** el comentario que lleva `secrets.env` cuando quedan valores por rellenar contenía el texto
  `PUT-YOUR-`, así que `install.sh` seguía diciendo *Values still to fill in* aunque se hubieran rellenado todos. Se
  encontró al ejecutar la etapa 0 de una carpeta generada en la VM de Azure.
- Probado en Azure, West Europe: VM y AKS creados y borrados con los scripts y desde la página, sin dejar nada en el
  grupo de recursos.

## 2.14.0 · 2026-11-26

Traefik es el controlador de Ingress que se instala por defecto, y dos correcciones encontradas en la prueba completa de
la 2.13.0 en AWS.

- **Traefik, instalado por defecto** (#60). La clase de Ingress ya era Traefik por defecto, pero la carpeta esperaba que
  el controlador estuviera en el clúster: k3s trae uno, un clúster genérico sin él dejaba DX inaccesible. Ahora, en
  Kubernetes, el primer paso de la etapa 0 instala Traefik con Helm (chart `traefik/traefik` 42.4.3, Traefik v3.7.20,
  namespace `traefik`, Service `LoadBalancer`, IngressClass `traefik` que no es la clase por defecto, timeouts de lectura
  de 10 minutos para las subidas a DAM, `lab-base/traefik-values.yaml`) **solo cuando el clúster no tiene la IngressClass
  `traefik`**; si la tiene (k3s en la instancia EC2 o en la PoC, un Traefik instalado antes) no hace nada. Cada decisión
  es un valor por defecto: la opción del asistente *Instalar Traefik si el clúster no tiene* y las respuestas headless
  `INGRESS_INSTALL` (`true`), `TRAEFIK_NS` (`traefik`) y `TRAEFIK_SERVICE` (`LoadBalancer`, `NodePort`, `ClusterIP`).
  ingress-nginx y las otras clases funcionan como antes (nunca se instalan), OpenShift mantiene sus Routes y el preset
  basic nunca lo instala. Con tu propio registro para todas las imágenes (#51) el chart y la imagen de Traefik están en el
  inventario y su namespace recibe el pull secret. `server/aws/eks-create.sh` pone Traefik tras el Network Load Balancer
  por defecto (`INGRESS=nginx` mantiene ingress-nginx, cuyo proyecto está retirado); `eks-destroy.sh` borra cualquiera de
  los dos. `uninstall.sh` deja el controlador (lo comparte el clúster): `helm uninstall traefik -n traefik` lo quita.
- **Registro propio, *solo imágenes de HCL*: también DXClient.** Los Jobs de push de Hello DX y ÓRBITA ejecutan HCL
  DXClient, un valor por defecto de los charts (`hclcr.io/dx-public/dxclient`) que la carpeta no escribía, así que seguía
  descargándose de hclcr.io. Ahora viene de tu registro (`<registro>/dx-public/dxclient:…`), con el pull secret copiado al
  namespace del release. El DX Delivery Operator no cambia (su imagen ya trae DXClient). Encontrado en la prueba en AWS de
  la 2.14.0.

- **ÓRBITA con Traefik.** El chart de ÓRBITA crea su Ingress con la clase `nginx` por defecto, que un Traefik no sirve
  nunca: `/orbita-api` respondía 404 desde DX en el entorno EC2, en un k3s de PoC o en cualquier clúster con Traefik. El
  paso indica ahora `ingress.className` con la clase del clúster (Traefik o la escrita en *Otro*); con ingress-nginx no
  cambia nada. Instalaciones existentes: `helm upgrade orbita … --reuse-values --set ingress.className=traefik`.
- **`install.sh --yes` sin terminal** (un job de CI, un Pod, una shell en segundo plano) con OpenBao:
  `lab-cicd/openbao-secrets.sh` se paraba con `/dev/tty: No such device or address`. Ahora dice qué variable exportar
  (`HCL_HARBOR_TOKEN`, `WPSADMIN_PASSWORD`...) y los usuarios de la demo toman la contraseña de wpsadmin, como al pulsar Intro.

## 2.13.0 · 2026-11-26

DX Delivery Operator 0.17.0, tu propio LDAP o Active Directory, tu propio registro para todas las imágenes (air-gapped), zona horaria y comprobador de requisitos de HCL, fijación de versiones de las carpetas anteriores e `install.sh` dentro de un Pod.

- **Registro propio para todas las imágenes y charts, para instalaciones air-gapped** (#51). *Usar otro repositorio de
  imágenes* tiene ahora un alcance: *Solo las imágenes de HCL* (por defecto, la carpeta es la misma que antes) o **Todas
  las imágenes y charts**. Con el segundo no viene nada de un registro público: la carpeta trae un inventario del preset
  elegido (`mirror/IMAGES.txt`, `mirror/images.json`, origen → destino), `mirror/mirror-images.sh` (skopeo, crane u oras
  para las imágenes, helm pull + helm push para los charts, `--dry-run`, `--save` / `--load` para un registro sin
  Internet; los logins como variables de entorno de ejemplo, sin secretos) y una comprobación previa,
  `mirror/check-images.sh`, que `install.sh` ejecuta como primer paso tras crear el pull secret en cada namespace (y en
  su ServiceAccount `default`). Se reescriben todas las referencias a imágenes y charts: values y manifiestos, los
  repositorios de Helm (`helm repo add` → `oci://`), los charts de los operadores, los manifiestos del operador de
  Keycloak y de las CRDs del DX Delivery Operator (descargados en `mirror/manifests/`) y las imágenes que los charts usan
  por defecto (`mirror/values/<chart>.yaml`). También el pod de prueba ldapsearch de un directorio existente (#52) y el DX Delivery Operator 0.17.0. Esquema de rutas: `<registro>/<registro original>/<ruta>` (por defecto) o
  plano. La CA del registro va en `internals-ca/registry-ca.crt`. Respuestas headless: `REGISTRY_SCOPE`,
  `REGISTRY_LAYOUT`, `REGISTRY_CHARTS_PATH`, `MIRROR_TOOL`, `MIRROR_PREFLIGHT`. Guía y límites conocidos:
  [docs/air-gapped.es.md](docs/air-gapped.es.md). El motor congelado no cambia (capa de salida `src/mirror.js`).
- **Directorio: tu LDAP o Active Directory, no solo el OpenLDAP de demo** (#52). La etapa 2 de la página ofrece ahora
  *OpenLDAP con usuarios de demo* (por defecto, sin cambios), *Tu LDAP*, *Tu Active Directory* o *Sin directorio*. Con
  un directorio existente no se instala ningún OpenLDAP: `lab-directory/custom-values.directory.yaml` da a DX el bloque
  LDAP nativo del chart (`type: other`, `serverType` Custom o Microsoft Active Directory, `customLdapSecret`), LDAPS con
  la CA del directorio, `preferredLanguage` y, solo cuando el directorio no tiene la forma que espera el chart, un
  configuration override con sus filtros, clases de objeto, bases de búsqueda y atributo de login (`uid`, `mail`,
  `sAMAccountName`, `userPrincipalName`). `install.sh` prueba la conexión antes de DX (ldapsearch desde un pod
  temporal), da el rol Administrator al grupo de administradores (XMLAccess), y Keycloak federa el mismo directorio
  (solo lectura, proveedor `ad` para Active Directory). **La contraseña de bind nunca se escribe en la carpeta**:
  `install.sh` la pide o lee `DIR_BIND_PASSWORD` (OpenBao: `dx/<DX_NS>/ad bindPassword`; o un Secret existente). ÓRBITA
  no da sus papeles de demo a usuarios de tu directorio salvo que lo diga `ORBITA_DEMO_PEOPLE`. Cada ajuste es un valor
  por defecto que se puede cambiar, también en modo headless (`dir` `ldap` / `ad`, `DIR_*`). La opción Active Directory
  cambia: la carpeta es `lab-directory/` (antes `lab-ldap-ad/`), ya no hay Secret `dx-ad-bind` con la contraseña en
  claro, y las claves `AD_*` se siguen leyendo; el preset basic conserva `BASIC_LDAP_*` con los mismos valores y además
  acepta `DIR_*`. BUILD-INFO.txt nombra el directorio (sin directorio decía OpenLDAP). Ver
  [docs/directory.es.md](docs/directory.es.md).
- **DX Delivery Operator 0.17.0** (antes 0.13.0; #53). El extra de CI/CD instala el chart
  `oci://ghcr.io/europesip/charts/dx-delivery-operator` 0.17.0 y aplica antes sus doce CRDs, incluido el nuevo
  `DXJavaExtension` (que también borra `--cleanup` y tiene comprobación de salud en Argo CD). El instalador sigue fijando
  solo `dxclient.acceptLicense=true`: se mantienen tal cual los valores por defecto de seguridad de la 0.15.0 (sin UID
  fijo, `runAsNonRoot`, seccomp `RuntimeDefault`, válido en OpenShift `restricted-v2`) y `javaExtensions.enabled: false`
  (sin webhook ni cert-manager). El ejemplo hello y los demás CRDs no cambian. Un operador más nuevo que ya esté en el
  clúster nunca baja de versión (#2). Documentación: docs/openbao.es.md.
- **Carpetas anteriores en un clúster más nuevo** (#2). La carpeta generada guarda con qué se generó: formato 2, la
  versión del instalador y los charts fijados al principio de `install.sh` (también `prepare.sh` y `demo.sh`), en su
  cabecera y en `BUILD-INFO.txt` (`bundle.format`, `operator`). El DX Delivery Operator, OpenBao, External Secrets
  Operator y Argo CD nunca bajan de versión: si el clúster ya tiene un chart más nuevo, el paso lo mantiene y lo dice
  (el operador se busca en todos los namespaces, porque sus CRD son de todo el clúster, y sus CRD no se vuelven a
  aplicar). `install.sh` se para al principio, con las versiones que no coinciden, cuando un operador más nuevo del
  clúster no sirve los tipos de la carpeta; el paso OP-2 los comprueba antes de aplicar el ejemplo hello. `--cleanup`
  borra uno a uno todos los tipos del operador que sirve el clúster. Sin CI/CD solo son nuevas las líneas de versiones.
  Ver [docs/troubleshooting.es.md](docs/troubleshooting.es.md).
- **Ajustes de DX en la sección Avanzado: zona horaria y comprobador de requisitos de HCL** (#3). Dos opciones nuevas
  en la página de detalles, cada una con su explicación (i): *Zona horaria de los contenedores de DX* (nombre IANA, por
  defecto `Europe/Madrid`, con sugerencias; un nombre no válido se rechaza con un mensaje claro) y *Comprobador de
  requisitos de HCL* (activado por defecto, como en el chart). Fijan `configuration.containerTimezone` (también en los
  values de Search, para que DX y Search vayan en la misma zona) y `configuration.prereqsChecker.enabled` de
  `lab-base/custom-values.yaml`. Se corrige el comentario del comprobador: es un sidecar en los pods con volúmenes que
  los comprueba cada día a las 08:00 y solo escribe en su log; nunca bloquea un pod. RUNBOOK.md, el guion del webinar
  en Word/PDF y BUILD-INFO.txt describen los dos ajustes, con el aviso de HCL: con sindicación de WCM o DAM Staging,
  todos los entornos de DX deben usar la misma zona horaria. Respuestas headless: `DX_TIMEZONE`, `prereqsChecker`. Con
  los valores por defecto los values son los mismos que antes (solo cambian los comentarios); el motor congelado no se
  toca (capa de salida `src/dxconfig.js`).
- **`install.sh` dentro de un Pod** (#34): la comprobación del clúster usa `kubectl get --raw /version` en lugar de
  `kubectl version`, que con kubectl 1.35 va a `localhost:8080` cuando solo hay la ServiceAccount del clúster y no hay
  kubeconfig. El resumen muestra `in-cluster (ServiceAccount)` cuando no hay contexto de kubeconfig. Capa de salida
  (`src/retry.js`): el motor y el test golden no cambian.
- **DX Delivery Operator 0.13.0** (antes *operador de Script Applications* 0.11.0; operador #52): el extra de CI/CD
  instala el operador con su nombre nuevo, chart `oci://ghcr.io/europesip/charts/dx-delivery-operator` y CRDs de
  `europesip/dx-delivery-operator`; todos los textos del asistente, el RUNBOOK y la documentación usan el nombre nuevo.
  Incluye los cambios de la 0.12.0 del operador (tipos de artefacto `theme` y `app`).

## 2.12.0 · 2026-11-22

- **Operador de Script Applications 0.11.0** (antes 0.3.1; operador #44, #45, instalador #43). El extra de CI/CD
  instala el operador 0.11.0 y aplica sus 11 CRD antes del `helm upgrade` (nuevos: DXWCMLibraryImport,
  DXWCMLibraryExport, DXExport, DXXMLAccess, DXWCMAdminTask); las comprobaciones de salud de Argo CD y la limpieza
  cubren los tipos nuevos. La DXConnection del ejemplo hello usa los nombres nuevos `portalCredentialsSecret` y
  `tlsCASecret` (el operador sigue aceptando los antiguos `credentialsSecret` y `caSecret`, con un aviso
  `DeprecatedField`) e indica `runtime: compose`. El operador pide ahora 500m de CPU / 512 MiB (estimador de recursos
  actualizado). Instalaciones existentes: aplicar los CRD de la 0.11.0 y `helm upgrade dxop … --version 0.11.0` (el
  paso OP-1 del RUNBOOK hace las dos cosas); sus recursos siguen funcionando.

- **Documentación: DX Core frente al Web Engine y bases de datos externas** (#41). [docs/core-vs-webengine.es.md](docs/core-vs-webengine.es.md): todas las diferencias encontradas con #38 en una página — versiones medidas del producto (WebSphere ND 9.0.5.29 sobre IBM Java 8 frente a Open Liberty 26.0.0.9 sobre Semeru 21, RHEL 8.10 frente a 9.8), valores del chart y credenciales, herramientas (ConfigEngine y Config Wizard solo en Core, DXClient común, XMLAccess en los dos), LDAP, base de datos (en Core la transferencia solo se puede hacer con ConfigEngine), importar y exportar (DXConnect frente a dxFileTransfer, formatos WCM), login y URLs. [docs/databases.es.md](docs/databases.es.md): servidor existente o instancia de pruebas por base de datos y servidor, ediciones y licencias, soporte de HCL CF239 y qué crean el instalador y el operador (#40). Sin cambios en la instalación generada.

## 2.11.0 · 2026-11-22

- **El servidor DX: DX Compose o DX Core** (#38). *Elige qué instalar* → *Servidor DX*: **DX Compose (Web Engine)**,
  marcado por defecto como siempre, o **DX Core**, el servidor tradicional de HCL Digital Experience 9.5 sobre
  WebSphere Application Server, del mismo chart. Headless: `DX_RUNTIME=compose|core` (por defecto `compose`), también
  con el preset `basic`. Fase 1 para Core: el portal base, con o sin DAM, sobre Derby; el directorio, la base de datos
  externa, IQ, Search, HCL Leap, el extra de Script Applications y las opciones de CI/CD y Keycloak se desactivan con una
  nota. Valores de Core: imagen `dx/core` (la del chart, `dx-compose/core`, no existe en hclcr.io), los secrets
  `dx-core-wps`, `dx-core-was` y `dx-core-configwizard`, `volumes.core` (profile, log, tranlog en `SC_RWO`),
  `networking.core.host`. Qué configura Core de otra forma, para la fase 2:
  [docs/dx-core-phase2.es.md](docs/dx-core-phase2.es.md).
- **Etiqueta `dx.europesip.com/runtime`** (`compose` | `core`) en el namespace de DX: siempre con Core y con el preset
  `basic`, para que Backstage y el operador distingan los dos. Con DX Compose fuera del preset `basic` la carpeta
  generada es exactamente la misma que en la 2.10.0.

## 2.10.0 · 2026-11-18

- **Preset `basic`: su propio PostgreSQL** (#35, `BASIC_PG`): un Cluster de CloudNativePG en el namespace de DX (el
  namespace compartido de los labs es el de DX), creado con el operador CNPG que ya está en el clúster (se quitan su
  instalación y su borrado; la instalación se para si falta el operador), y después la transferencia desde Derby
  (~15 min más), como el Lab 2B. Copia `setup-postgres-dx.sql` en `lab-bbdd/` antes de `install.sh`. Desactivado por
  defecto.

## 2.9.0 · 2026-11-18

- **Preset `basic`: un LDAP que ya existe** (#35): `BASIC_LDAP_HOST`, `BASIC_LDAP_PORT`, `BASIC_LDAP_SUFFIX` y
  `BASIC_LDAP_SECRET` (un Secret con `bindUser`/`bindPassword` que ya está en el namespace de DX). DX se autentica
  contra ese directorio como en el Lab 2A (wpsadmin sigue funcionando); no se instala nada en otro namespace.
  Desactivado por defecto.

## 2.8.0 · 2026-11-18

- **Preset headless `basic`** (#32): un portal de pruebas sencillo (Lab 1: DX Compose con Derby) para un Job sin
  intervención en el mismo clúster, como el botón *Install a new portal › Basic* del plugin HCL DX de Backstage. Solo
  se crea y se limpia el namespace de DX. `IMAGE_PULL_SECRET` usa un pull secret que ya existe (sin token personal de
  HCL; `helm pull` también lo lee), y `TLS_ISSUER` da al Ingress un certificado de cert-manager. `BASIC_DAM` (por defecto true: Lab 1
  completo con DAM y Content Composer; false: solo Web Engine, la mitad de recursos). Desactivado por
  defecto: los demás presets generan la misma carpeta.
- **Imagen:** el CLI headless (`node bin/dx-installer.mjs`) y `openssl`, para que un Job con la imagen del instalador
  genere la carpeta y ejecute `install.sh`.

- `catalog-info.yaml` (comentado) para que el portal del desarrollador de EUROPESIP (Backstage) muestre el asistente en su
  catálogo (#21). Solo metadatos: no cambia el asistente, su imagen ni su chart.

- Los usuarios LDAP de demo tienen **`displayName`** ("<nombre> <apellidos>", por ejemplo Macarena Cortés): HCL People
  Service lo muestra (su mapeo LDAP es `displayName=displayName`); antes, el directorio salía sin nombre visible.

- **SOPS (age) para los secretos de la base del webinar**, opcional y desactivado por defecto (*Tus datos › SOPS:
  secretos cifrados*): una o varias claves **públicas** de age, cada una con un nombre opcional; una clave privada se
  rechaza. El zip lleva `.sops.yaml` (todas las claves, con los nombres como comentarios), prepare.sh un último paso que
  cifra `lab-base/secret-harbor.yaml` y `lab-base/secrets.yaml` con el `sops` de verdad (otra vez, si una demo los
  descifró), el paso 1-1 los descifra, y el RUNBOOK dice quién puede descifrar y cómo añadir o quitar una clave
  (`sops updatekeys`). BUILD-INFO.txt nombra las claves.
- **Webinar, paso 0-3:** el CLI secret del Harbor de HCL ya no va en la línea de comandos (ni en RUNBOOK.md / demo.sh):
  solo el usuario, Helm pide la contraseña; después `ls -l charts/`. Sin terminal, demo.sh la lee del pull secret.
  El pull secret tiene su propio fichero, `lab-base/secret-harbor.yaml`.
- **Webinar, deployment key de IQ:** vuelve a `lab-iq/custom-iq-values.yaml`, con un comentario que explica por qué
  (hcl-dx-iq 1.0.3 no la lee de un Secret) y cómo no tenerla en claro en Git (SOPS o `--set`); desaparecen el Secret
  `iq-deployment-key` y el `--set` del paso 4-3.
- **Webinar, paso 0-1:** `kubectl top nodes` (CPU y memoria en uso de cada nodo), como en el vídeo; no detiene la demo
  si el clúster no tiene metrics-server.
- Webinar: sin menciones a Keycloak/ÓRBITA en los comentarios del clúster de PostgreSQL y de la capa LDAP.

- **Modo headless**: el motor funciona sin la página web, en Node. `import {generateInstall, schema} from
  "hcl-dx-compose-installer/headless"` y la CLI `dx-installer generate --answers answers.json --out dir` toman las
  respuestas del asistente (las mismas claves que la página) y devuelven la misma carpeta `dx-install/`. Para
  automatizar, por ejemplo una plantilla de Backstage «Nuevo entorno de HCL DX»; la carpeta la sigue instalando una
  persona con `helm` de verdad.
- **Sin secretos por defecto**: las credenciales se rechazan en las respuestas; las contraseñas que necesita la
  instalación se generan al azar en `secrets.env`, que leen los scripts; `secretFiles` enumera los ficheros que no deben
  ir a Git. Con `secrets: "include"` la carpeta es la misma que descarga la página.
- `schema()` / `dx-installer schema`: JSON Schema de las respuestas. Ejemplos en `docs/headless-examples/`.
  Documentación: [docs/headless.es.md](docs/headless.es.md). La página web y la carpeta generada no cambian.

- **TechDocs para Backstage** (#28): `mkdocs.yml`, una página de introducción para el catálogo, una página de
  **requisitos** (instalador e instalación generada) y la del modo headless, en inglés y español; `catalog-info.yaml`
  lleva `backstage.io/techdocs-ref`, así el portal interno del desarrollador de EUROPESIP muestra la documentación. Los
  enlaces a ficheros fuera de `docs/` son ahora enlaces absolutos a GitHub.

## 2.7.1 · 2026-11-10 · Nombre nuevo: DX Installer Wizard, de EuropeSIP

- **El instalador pasa a llamarse «DX Installer Wizard»** (de EuropeSIP), en la página web, el README, los ficheros
  generados, los guiones Word y PDF y las notas del chart: el nombre anterior, «HCL DX Compose Installer», podía hacer
  pensar en un producto de HCL. No lo es: es una herramienta de código abierto de EuropeSIP para HCL DX Compose. No cambia
  nada más (mismos nombres de repositorio, imagen y chart).

## 2.7.0 · 2026-11-10 · CAs corporativas (LDAPS, PostgreSQL por SSL), login por email, el showroom del webinar

- **OpenLDAP y PostgreSQL vienen siempre con SSL** (en cualquier configuración que los instale), como lo harían un
  directorio y una base de datos corporativos: dos CAs raíz corporativas, *EUROPESIP Corporate Directory Root CA* y
  *EUROPESIP Corporate Database Root CA*, cuyos certificados quedan en `internals-ca/` (lo que te daría IT); `prep-pki/`
  hace el papel de IT (claves de las CAs y certificados de servidor, solo la preparación). OpenLDAP sirve LDAPS (636) y
  exige TLS (`olcSecurity: tls=1`); PostgreSQL (CloudNativePG) usa su certificado de servidor y rechaza cualquier
  conexión sin SSL (`hostnossl all all all reject`). La CA de OpenSearch sigue aparte.
- **DX confía en las CAs corporativas** con `configuration.webEngine.customTruststoreSecrets` (secret `dx-corporate-cas`),
  se conecta al LDAP por LDAPS (`port: 636`, `sslEnabled: true`) y a PostgreSQL con `?sslmode=verify-full` (la única
  forma que funciona en todos los pasos de CF239 y valida el certificado: ver el `issues.md` del showroom). Keycloak
  federa el LDAP por LDAPS con la CA del directorio en su truststore.
- **Login con el email o con el nombre corto**: un configuration override (`loginProperty` `uid` y `mail` en el
  `ldapRegistry` del chart), junto al de `preferredLanguage`.
- **Los usuarios LDAP de demo llevan los nombres y emails reales de EUROPESIP** (uid, grupos y contraseñas sin cambios).
- **Webinar, etapa 2**: primero una capa LDAP básica (`custom-values.ldap-basic.yaml`, 389 en claro); el paso 2-3 sube las
  CAs corporativas y aplica la capa completa (overrides + LDAPS), y el paso 2-4 cierra el LDAP en claro en directo. La
  carpeta del webinar incluye también `lab-ldap/example-active-directory.yaml`, un ejemplo avanzado de Active Directory
  (no se aplica).
- **IQ 1.0.3 ignora `dbTlsEnabled`**: con la base de datos de IQ en PostgreSQL, `pg_hba` mantiene una excepción solo para `iqdb`.
- **El showroom del webinar**: los ficheros generados del webinar (con las credenciales ocultas), la presentación y el
  vídeo se publican en su propio repositorio, [hcl-dx-compose-showroom](https://github.com/europesip/hcl-dx-compose-showroom).

## 2.6.0 · 2026-11-10 · Webinar más en directo y soporte

- **Webinar, etapa 0 en directo**: `prepare.sh` solo crea el namespace de las herramientas de terceros e instala OpenLDAP
  y PostgreSQL. La demo crea el namespace de DX (enseña el YAML genérico y el de OpenShift, con las anotaciones de SCC
  que exige HCL, y aplica uno), hace login en el Harbor de HCL y descarga los charts. El secret del
  administrador de OpenLDAP pasa a `lab-ldap/secrets.openldap.yaml`; el secret de bind de DX se aplica en el paso 2-1.
- **LiteLLM abre la etapa 4, con IQ** (indicación de HCL: instalarlo antes de DX resultaba confuso), en la instalación y
  en el webinar: solo lo usa IQ, y la documentación de HCL lo tiene dentro de IQ. Sin IQ no se instala.
- **DX comprobado con `kubectl port-forward` antes del Ingress** (paso nuevo tras instalar DX, en la instalación y en el
  webinar): la mayoría de los problemas vienen de la red, así que primero se llega a DX por un túnel hasta su HAProxy,
  sin Ingress, DNS ni puertos abiertos; muestra el código HTTP y nunca falla.
- **Rol Administrator para dxadmins (XMLAccess), nuevo paso 2-2** con su fichero `lab-ldap/admin-role.xml`, generado por el
  instalador (solo con el OpenLDAP de demo; hasta ahora el webinar lo añadía a mano).
- **Interfaz de administración de Search activada** (`configuration.searchMiddleware.adminUI.enabled: true` en
  `custom-values.search.yaml`, desactivada por defecto en el chart): fuentes de contenido, crawlers y mapeo de campos en
  `/dx/ui/search/admin-ui`.
- **Certificados de OpenSearch, un paso cada uno** (5-1 a 5-5): la CA, los certificados admin, node y client y los
  secrets, cada comando visible en lugar de un bucle.
- **Deployment key de IQ con `--set`**: sale de `custom-iq-values.yaml` al Secret `iq-deployment-key`
  (`lab-iq/secrets.yaml`); la instalación de IQ la lee en una variable y la pasa con `--set`, porque el chart 1.0.3
  aún no puede leerla de un secret.
- RUNBOOK y guion Word/PDF: las dos formas habituales de crear objetos de Kubernetes (imperativa y declarativa) y por
  qué el webinar sigue la declarativa (GitOps); las capas de valores, `--reuse-values` y el fichero único de valores.
- **Soporte** (comentarios de usuarios): `BUILD-INFO.txt` en la carpeta (versión del instalador, plataforma, Ingress,
  Helm y opciones, sin secretos) y la misma marca al principio de los scripts y del RUNBOOK; `support/environment-info.sh`
  (equipo, herramientas, clúster, Ingress y el acceso a DX capa a capa), incluido también en `--collect`; un paso de
  diagnóstico del acceso tras el Ingress (DX por `kubectl port-forward`, controlador de Ingress, puerto 443, DNS).
- **Correcciones encontradas en las pruebas de la versión**: el PoC de un nodo (WSL2 / Linux) espera a la ServiceAccount
  `default` de un k3s recién instalado (el paso 0-1 fallaba); la VPC nueva del entorno EC2 de AWS usa `10.100.0.0/16` en
  lugar de `10.42.0.0/16`, que es la red de pods de k3s (los pods no llegaban a la API de Kubernetes y Longhorn no
  arrancaba). Ahora se rechaza un rango de VPC dentro de las redes de k3s. El diagnóstico del acceso prueba todas las direcciones
  del Ingress (LoadBalancer, externa e interna del nodo, la que resuelve el nombre) antes de decir que falla el puerto
  443: en la nube, el LoadBalancer de k3s muestra una dirección privada.
- **Compatibilidad con Helm 3**: los scripts generados para Helm 4 adaptan solos `--wait=legacy` y `--force-conflicts`
  cuando encuentran Helm 3.
- Página de **errores frecuentes** ([docs/troubleshooting.es.md](docs/troubleshooting.es.md)): k3s dentro de WSL y los
  puertos 80/443, `nip.io` bloqueado por el DNS, Helm 3, `ImagePullBackOff`, las variables de LiteLLM; enlazada desde el
  README y las preguntas frecuentes.

## 2.5.0 · 2026-11-09 · Aviso de alcance

- **Aviso de alcance** ([#5](https://github.com/europesip/hcl-dx-compose-installer/issues/5)): *Empezar* abre un diálogo
  con para qué sirve el instalador y para qué no (demos y PoC, sin ajuste para producción, las opciones más frecuentes,
  Servicios Profesionales para entornos grandes, se ofrece tal cual bajo licencia MIT). Hay que aceptarlo cada vez que se
  empieza. El mismo texto abre el RUNBOOK.md generado y la guía Word/PDF del webinar.

## 2.4.1 · 2026-11-08 · Operador de Script Applications 0.3.1

- El operador se instala en la **0.3.1**: una sola petición XMLAccess a la vez a DX (las simultáneas a veces volvían
  vacías y una página o un tema mostraban `DXError` durante un rato).

## 2.4.0 · 2026-11-08 · Operador de Script Applications 0.3.0

- El operador se instala en la **0.3.0**, cuyos recursos llevan todos el prefijo DX: el ejemplo hello es ahora un
  `DXScriptApplication` (y un `DXPage`), y los health checks de Argo CD y `--cleanup` usan `DXScriptApplication`,
  `DXDamCollection` y `DXDatabase` (DXDatabase admite ahora PostgreSQL, Oracle y SQL Server).
- Repetir una instalación anterior: el ejemplo hello nuevo adopta la aplicación que ya está en DX; el
  `ScriptApplication` antiguo se queda en Kubernetes (mira las notas de migración del operador 0.3.0 para quitarlo).

## 2.3.1 · 2026-11-08 · Operador de Script Applications 0.2.1

- El operador se instala en la **0.2.1**: gestiona también **temas** de DX (DXTheme) y ya no se queda en `DXError` (HTTP 401)
  cuando DX se reinicia, cosa que pasa en todas las instalaciones, porque DX se actualiza después de instalar el operador.
- Sus CRDs se aplican desde el tag del operador antes de su chart: Helm solo instala CRDs en la primera instalación, así
  que repetir la instalación sobre un operador anterior también trae el CRD nuevo de DXTheme.
- El health check de Argo CD y `--cleanup` incluyen DXTheme.

## 2.3.0 · 2026-11-08 · Tema de Keycloak, cierre de sesión, reintentos y recursos

- **Tema de login de Keycloak**: el tema por defecto de Keycloak (con su logo) o, marcando *Tema de login de EUROPESIP*,
  un tema de EUROPESIP (logo, colores, fondo degradado) montado desde un ConfigMap. **Cierre de sesión completo**:
  «Finalizar sesión» en DX también cierra la sesión de Keycloak.
- **Las descargas se reintentan** en `install.sh` (charts, repositorios, manifiestos); un `helm upgrade` solo se reintenta
  si no se pudo descargar el chart.
- **Estimación de recursos**: las páginas de despliegue, la de descarga y RUNBOOK.md muestran la CPU y la memoria que pide
  la instalación elegida, separadas en software de HCL, pre-requisitos y extras, con el aviso de que el requisito de HCL
  solo cubre el software de HCL. Los tamaños de AWS se comprueban contra la instalación mayor.
- **AWS**: coste por hora, por día y por mes (24×7) en el desglose del tamaño elegido.
- **Guion del webinar (Word / PDF)**: un anexo sobre las opciones avanzadas y los recursos.
- `install.sh --collect` ya no avisa «could not copy the Liberty logs» cuando sí se copiaron.

## 2.2.0 · 2026-11-08 · Repositorio de imágenes propio, Keycloak, versión en pantalla

- **Versión y fecha de compilación en el pie de página**, para saber qué versión se está ejecutando.
- **Usar otro repositorio de imágenes** (sustituye a la opción «air-gapped, en construcción»): las imágenes y los charts
  de HCL vienen de tu Harbor, Quay, Artifactory... en lugar de hclcr.io, con una ventana que explica las condiciones (una
  copia de las imágenes con los mismos nombres, o un proxy / mirror). El e-mail de la cuenta de HCL se pide aparte, solo
  para el script de tablas de PostgreSQL.
- **Keycloak (inicio de sesión único)**, pre-integrado con el OpenLDAP de la instalación, opcional e independiente de
  OpenBao: operador oficial, realm con federación del LDAP y la capa OIDC de DX. Las comprobaciones opcionales de IQ entran
  con el formulario del portal cuando está activado, y se usa ÓRBITA 3.1.2. Por qué está cada ajuste:
  [docs/third-party.es.md](docs/third-party.es.md).
- El operador de Script Applications se instala en la 0.1.3 (funciona con DX con OpenID Connect).
- [docs/third-party.es.md](docs/third-party.es.md): las peculiaridades de cada producto de terceros (OpenLDAP, PostgreSQL,
  LiteLLM, MCP, OpenBao, Argo CD, Keycloak).

## 2.1.2 · 2026-11-08 · CI/CD avanzado

- **CI/CD avanzado** en el despliegue Personalizado: OpenBao (gestor de secretos) con External Secrets Operator, Argo CD y
  el operador de Script Applications; desactivados por defecto, aún no en OpenShift.
- **Usar el gestor de secretos**: ninguna credencial en el zip; solo se pide el usuario de Harbor. [docs/openbao.es.md](docs/openbao.es.md).
- La compilación de la imagen reintenta sus descargas (las etiquetas 2.1.0 y 2.1.1 existen pero nunca se publicaron, por
  una caída de GitHub y un arreglo de ese arreglo).

## 2.0.x · 2026-11-07

- 2.0.0: el nuevo instalador (React + Tailwind, motor propio, entornos en AWS, despliegues rápidos incluido el webinar).
- 2.0.1 - 2.0.3: acceso a ROSA, documentación, guion del webinar en Word y PDF, carpetas con nombre según su contenido, MCP
  por HTTPS, Claude directamente (API de Anthropic) como proveedor de IA.
