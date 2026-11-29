# Modo headless: el instalador sin su página web

[English](headless.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

El motor del DX Installer Wizard puede funcionar **sin su página web**, en Node: una librería y una pequeña herramienta
de línea de comandos toman las respuestas del asistente en un fichero JSON y devuelven la misma carpeta `dx-install/`
que descarga la página. Está pensado para automatizar, por ejemplo una **plantilla de Backstage «Nuevo entorno de HCL
DX»** en un portal interno del desarrollador (IDP), un job de CI o un script.

> **La carpeta la sigue ejecutando una persona, con `helm` de verdad, siguiendo el RUNBOOK.** HCL DX no se instala con
> Argo CD ni con ningún controlador GitOps: sus charts de Helm guardan estado en la release (hooks, actualizaciones,
> transferencia de la base de datos). En un flujo automatizado, Git guarda y revisa la carpeta generada (un merge
> request); una persona (o un job manual de CI que ejecuta el mismo `install.sh`) la instala.

## Librería

Node 20.19 o posterior. Hasta que se publique como paquete, se instala desde una etiqueta de release:

```bash
npm install github:europesip/hcl-dx-compose-installer#v2.10.0
```

```js
import {generateInstall, schema, validateAnswers} from "hcl-dx-compose-installer/headless";

const r = generateInstall({
  answers: {schemaVersion: 1, preset: "all", DX_HOST: "dx.example.com", HCL_HARBOR_USER: "tu@example.com", dxcLicense: true},
  lang: "es",            // o "en": idioma del RUNBOOK y de los mensajes
  secrets: "omit",       // el valor por defecto: ver «Secretos»
});
if (!r.ok) throw new Error(r.check.err.join("\n"));
r.files;        // {"install.sh": {text, mode}, "RUNBOOK.md": {...}, ...}  sin ningún secreto: se puede subir a Git
r.secretFiles;  // {"secrets.env": {...}, "lab-base/secrets.yaml": {...}, ...}  FUERA de Git
r.zip;          // Uint8Array: la carpeta dx-install/ completa, como la descarga la página
r.check.warn;   // avisos, como en la página
```

| Función | Qué hace |
|---|---|
| `generateInstall({answers, lang, secrets})` | La carpeta. `ok` es false cuando `check.err` no está vacío (falta el host, opción no válida...) |
| `schema()` | JSON Schema de las respuestas: cada clave, su tipo, sus valores posibles y su valor por defecto. Sirve para construir un formulario, por ejemplo los parámetros de una plantilla de Backstage |
| `validateAnswers(answers, {secrets})` | Solo las comprobaciones de las respuestas (claves desconocidas, tipos, valores, secretos) |
| `VERSION`, `SCHEMA_VERSION` | Versión del instalador y del formato de las respuestas |

## Respuestas

Las respuestas son las opciones de la página web, con los mismos nombres (`src/state.js`, `DEFAULTS`). Solo `preset`
es obligatoria; cada clave que no se indique toma su valor por defecto. Una clave desconocida es un error, para que
una errata no pase desapercibida. Ejemplos: [`docs/headless-examples/`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/docs/headless-examples) (`poc.json`,
`webinar.json`, `all.json`).

| Clave | Valores |
|---|---|
| `preset` | `all` (todas las etapas y extras), `webinar` (etapas 0-5 como en el webinar: `prepare.sh` + `demo.sh`), `custom` (lo que indiques) |
| `platform` | `kubernetes`, `openshift`, `poc` (k3s en una máquina) |
| `DX_HOST` | Nombre del portal (PoC: `dx-demo.127.0.0.1.nip.io` por defecto) |
| `DX_NS`, `SHARED_NS` | Namespaces de HCL DX y de las herramientas de terceros |
| `INGRESS_KIND`, `SC_RWO`, `SC_RWX`, `helm` | Ingress (`traefik` por defecto, `nginx`, `other` con `INGRESS_CLASS`), clases de almacenamiento, Helm 3 o 4 |
| `INGRESS_INSTALL`, `TRAEFIK_NS`, `TRAEFIK_SERVICE` | Con `traefik` en Kubernetes: `true` (por defecto) instala Traefik (chart `traefik/traefik`) cuando el clúster no tiene la IngressClass `traefik`, y no hace nada si la tiene (k3s); su namespace (`traefik`) y el tipo de su Service (`LoadBalancer`, `NodePort`, `ClusterIP`). `false`: nunca se instala. No para la PoC, OpenShift ni `basic` |
| `lab1b`, `dir`, `db`, `lab3`, `lab3b`, `iqdb`, `iqrag`, `lab4`, `lab5`, `keycloak`, `cicd*`... | Las etapas y extras de la página |
| `dir` | El directorio (#52): `openldap` (por defecto, se instala el OpenLDAP de demo), `ldap` (un LDAP que ya existe), `ad` (Active Directory), `none`. `ldap` / `ad` no valen con el webinar |
| `DIR_HOST`, `DIR_PORT`, `DIR_SSL`, `DIR_CA_FILE` / `DIR_CA_SECRET`, `DIR_BASE_DN`, `DIR_USER_BASE`, `DIR_GROUP_BASE`, `DIR_BIND_DN` / `DIR_BIND_SECRET`, `DIR_LOGIN_ATTR`, `DIR_USER_CLASS`, `DIR_GROUP_CLASS`, `DIR_MEMBER_ATTR`, `DIR_ADMIN_GROUP`, `DIR_TEST_IMAGE`, `ORBITA_DEMO_PEOPLE` | Tu directorio, solo con `dir` `ldap` o `ad`; cada valor vacío toma el de por defecto del tipo. La contraseña de bind nunca es una respuesta: `install.sh` la pide o lee `DIR_BIND_PASSWORD`. Ver [Directorio](directory.es.md). `AD_HOST`, `AD_PORT`, `AD_BASE_DN`, `AD_BIND_USER` y `AD_CA_FILE` (anteriores a #52) se siguen leyendo si las `DIR_*` están vacías |
| `DX_TIMEZONE` | Zona horaria de todos los contenedores de DX (`configuration.containerTimezone`, también en Search): un nombre IANA, `Europe/Madrid` por defecto (`UTC`, `Europe/London`...). Un nombre no válido es un error. Con sindicación de WCM o DAM Staging, todos los entornos de DX deben usar la misma zona horaria |
| `prereqsChecker` | `true` (por defecto, como el chart): el sidecar comprobador de requisitos de HCL en los pods con volúmenes, que los comprueba cada día a las 08:00 y escribe el resultado en su log. `false`: sin sidecar |
| `altRegistry`, `REGISTRY`, `REGISTRY_USER`, `REGISTRY_SCOPE`, `REGISTRY_LAYOUT`, `MIRROR_TOOL`, `MIRROR_PREFLIGHT` | Tu propio registro de imágenes. `REGISTRY_SCOPE` `hcl` (por defecto): solo las imágenes y charts de HCL; `all`: todas las imágenes y charts, para instalaciones air-gapped (inventario, script de copia, comprobación previa): [air-gapped.es.md](air-gapped.es.md) |

La lista completa, con tipos y valores por defecto: `dx-installer schema`.

El botón **Configuración › Exportar** de la página web escribe este mismo formato (`dx-installer-config.json`), así que
un fichero exportado desde la página es un fichero de respuestas. Sus claves extra `exported`, `cloud` y
`encryptedSecrets` no son respuestas y aquí se ignoran (`encryptedSecrets` con un aviso: solo la página lo descifra).
Ver [Exportar e importar la configuración](config-file.es.md).

## Secretos

**`secrets: "omit"` (por defecto).** Las respuestas no pueden llevar ninguna credencial (`HCL_HARBOR_TOKEN`, claves de
API, contraseñas): se rechazan. La carpeta se divide para que la parte que va a Git no tenga ningún secreto:

- Las contraseñas que la instalación necesita igualmente (wpsadmin, LDAP, bases de datos, usuarios de demo) se
  **generan al azar** en cada llamada, nunca la contraseña documentada por defecto, y se escriben en
  **`secrets.env`**, junto con la clave de LiteLLM.
- `install.sh` (o `prepare.sh` y `demo.sh`) lee `secrets.env` de su propia carpeta; el RUNBOOK dice que se ejecute
  `source secrets.env` antes de copiar un comando.
- Las credenciales que no se dieron (el secreto CLI de HCL Harbor, la clave de API de la IA) se rellenan en la máquina
  que ejecuta la carpeta: `secrets.env` y los ficheros de secretos llevan `PUT-YOUR-...-HERE`, y el script se para y
  los enumera mientras quede alguno.
- `secretFiles` enumera cada fichero con un secreto (`secrets.env`, los `secrets.yaml`, el LDIF con los hashes de las
  contraseñas, las propiedades de la base de datos): guárdalos en un gestor de contraseñas u OpenBao, nunca en Git.

**`secrets: "include"`.** Las respuestas pueden llevar las credenciales, como en la página web, y la carpeta es byte a
byte la que descarga la página (salvo la fecha de generación y las sales aleatorias del LDIF). `secretFiles` sigue
diciendo qué ficheros las tienen.

## Preset `basic`: un portal de pruebas sencillo, instalado por un Job

`preset: "basic"` (solo headless) genera el **Lab 1**: DX Compose con Derby, sin directorio, sin base de datos
externa, sin IQ y sin Search. Está pensado para ejecutarse **sin intervención dentro del mismo clúster**: por ejemplo,
lo usa el plugin HCL DX de Backstage en su botón *Install a new portal › Basic*. Además de las respuestas habituales
admite:

| Clave | Qué hace |
|---|---|
| `IMAGE_PULL_SECRET` | Nombre de un Secret `kubernetes.io/dockerconfigjson` que **ya existe** en `DX_NS`, por ejemplo creado por un ExternalSecret. Ni `regcred` ni token personal de HCL: lo usan las imágenes, y `helm pull` lee sus credenciales (`--registry-config`) para bajar el chart |
| `altRegistry` + `REGISTRY` | De dónde vienen las imágenes y el chart, normalmente un **proxy caché de hclcr.io en Harbor** (p. ej. `harbor.example.com/hclcr-proxy`) |
| `BASIC_DAM` | `true` (por defecto): Lab 1 completo, con DAM, Content Composer, el procesador de imágenes y la persistencia de DAM (unos 4,8 CPU y 10,5 GiB solicitados). `false`: el portal más ligero, Web Engine con Derby, HAProxy y Ring API (unos 2,6 CPU y 5 GiB) |
| `BASIC_PG` | `true`: su propio PostgreSQL, un Cluster de CloudNativePG en `DX_NS` creado con el operador CNPG que ya está en el clúster (nunca instala uno), y la transferencia desde Derby (~15 min más). Copia antes `setup-postgres-dx.sql` en `lab-bbdd/`. `false` (por defecto): Derby |
| `DX_RUNTIME` | El servidor DX. `compose` (por defecto): DX Compose, el Web Engine. `core`: DX Core, el servidor tradicional de HCL DX 9.5 sobre WebSphere Application Server (#38). Fase 1: portal base, con o sin DAM (`BASIC_DAM`), sobre Derby; no con `BASIC_PG` ni `BASIC_LDAP_*`, y solo con los presets `basic` y `custom`. El namespace lleva la etiqueta `dx.europesip.com/runtime=core` (el preset `basic` etiqueta los namespaces de Compose como `compose`). Qué configura Core de otra forma: [dx-core-phase2.es.md](dx-core-phase2.es.md) |
| `BASIC_LDAP_HOST`, `BASIC_LDAP_PORT`, `BASIC_LDAP_SUFFIX`, `BASIC_LDAP_SECRET` | Un directorio que **ya existe** (no se instala OpenLDAP): host, puerto (389), DN base y un Secret que ya existe en `DX_NS` con `bindUser` y `bindPassword` (por defecto `dx-ldap-bind`, por ejemplo creado por un ExternalSecret). DX recibe el bloque LDAP nativo (tipo other) y la propiedad `preferredLanguage`, como el Lab 2A; wpsadmin sigue funcionando. Host vacío: sin LDAP. Desde #52 el preset basic también acepta `dir` `ldap` / `ad` con las claves `DIR_*` (LDAPS, Active Directory, grupo de administradores), e `install.sh` prueba la conexión antes de DX ([Directorio](directory.es.md)) |
| `TLS_ISSUER` | Un `ClusterIssuer` de cert-manager: el Ingress recibe un certificado público (Secret `dx-tls-public`); HAProxy mantiene detrás su certificado autofirmado |

Qué cambia en la carpeta:
- solo se crea el namespace `DX_NS`;
- `install.sh --cleanup` y `uninstall.sh` no tocan nada más (ningún namespace de herramientas de terceros);
- `install.sh --yes` se ejecuta sin preguntar. Cada paso escribe `━━━ [n/m] <etapa> · <id> · <título>`, fácil de
  seguir desde un log;
- `install.sh` necesita `kubectl`, `helm`, `openssl` y `curl`. La imagen del instalador los trae todos, y también el
  CLI.

Ejemplo: un Job con la imagen del instalador, las respuestas montadas desde un Secret y `secrets: "include"`, para que
la contraseña de wpsadmin sea la elegida.

```bash
node /app/bin/dx-installer.mjs generate --answers /answers/answers.json --secrets include --out /work/dx-install
/work/dx-install/install.sh --yes
```

```json
{"schemaVersion": 1, "preset": "basic", "platform": "kubernetes", "DX_NS": "dx-basic-1", "DX_HOST": "dx-basic-1.example.com",
 "INGRESS_KIND": "nginx", "SC_RWO": "longhorn", "SC_RWX": "longhorn", "altRegistry": true,
 "REGISTRY": "harbor.example.com/hclcr-proxy", "IMAGE_PULL_SECRET": "harbor-hclcr-pull", "TLS_ISSUER": "letsencrypt-prod",
 "LAB_PASSWORD": "<la contraseña de wpsadmin: solo en un Secret>"}
```

El Job instala con `helm` real (nunca con Argo CD), así que su ServiceAccount necesita permisos amplios en el clúster:
crear namespaces y todo lo que el chart de HCL crea dentro (Roles, RoleBindings, StatefulSets, PVCs...). La
documentación del plugin HCL DX de Backstage explica la ServiceAccount que usa.

`install.sh` también funciona dentro de un Pod que solo tiene esa ServiceAccount del clúster, sin kubeconfig: comprueba
el clúster con `kubectl get --raw /version` y el resumen muestra el contexto como `in-cluster (ServiceAccount)`.

## Línea de comandos

La CLI es `bin/dx-installer.mjs`. **No está publicada en npm**: nunca la ejecutes con `npx`, el nombre `dx-installer` en npm no es
nuestro y descargaría código de otra persona. Ejecútala con la imagen publicada o desde un clon.

Con la imagen (Docker; con Podman rootless añade `--userns=keep-id`), en la carpeta del fichero de respuestas.
`--user` hace que los ficheros generados sean tuyos:

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work \
  ghcr.io/europesip/hcl-dx-compose-installer:latest \
  node /app/bin/dx-installer.mjs generate --answers answers.json --out dx-install
```

Desde un clon, con Node 20.19 o posterior (la CLI solo usa Node: no hace falta `npm install`):

```bash
git clone --depth 1 https://github.com/europesip/hcl-dx-compose-installer.git
DXI=hcl-dx-compose-installer/bin/dx-installer.mjs
node $DXI generate --answers answers.json --out dx-install      # la carpeta (enumera los ficheros con secretos)
node $DXI generate --answers answers.json --zip dx-install.zip  # el zip, como lo descarga la página
node $DXI generate --answers answers.json --lang es --secrets include --out dx-install
node $DXI schema                                                # el JSON Schema de las respuestas
node $DXI --version
```

Los mismos argumentos sirven tras `node /app/bin/dx-installer.mjs` en la imagen. Para obtener exactamente la misma
carpeta que la página que exportó el fichero, usa su versión: la etiqueta de la imagen (`:2.18.1`) o la del clon
(`--branch v2.18.1`). **Configuración → Exportar → Avanzado: modo headless** en la página muestra los dos comandos con
su versión.

Código de salida: `0` hecho, `1` las respuestas o la carpeta tienen errores (en stderr), `2` uso incorrecto. Con
`--out`, los ficheros con secretos se escriben con permisos `600`.

## Caso de uso: Backstage «Nuevo entorno de HCL DX»

1. La plantilla pide las respuestas (su formulario se puede construir con `schema()`).
2. Una acción del scaffolder llama a `generateInstall()` y abre un merge request con `files` en un repositorio de
   entornos (no un repositorio que aplique Argo CD).
3. `secretFiles` van a OpenBao o se entregan a quien instala; nunca a Git.
4. Tras la revisión, una persona ejecuta `install.sh` con `helm` de verdad (o lo ejecuta un job manual de CI),
   siguiendo el RUNBOOK.
