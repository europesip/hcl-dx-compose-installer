<p align="center"><img src="public/europesip-logo.svg" alt="EUROPESIP" width="260"></p>

<h1 align="center">DX Installer Wizard</h1>

<p align="center"><i>para HCL DX Compose · de EuropeSIP (no es un producto de HCL)</i></p>

<p align="center"><b>De cero a un HCL DX Compose funcionando, paso a paso.</b><br>
Un instalador web guiado para pruebas de concepto y entornos de pruebas, de <a href="https://www.europesip.com">EUROPESIP</a>.</p>

<p align="center"><a href="README.md">English</a> · <b>Español</b> · <a href="docs/faq.es.md">Preguntas frecuentes</a> · <a href="docs/troubleshooting.es.md">Errores frecuentes</a> · <a href="docs/deploy.es.md">Docker y Helm</a> · <a href="docs/aws.es.md">AWS</a> · <a href="docs/azure.es.md">Azure</a> · <a href="docs/ovh.es.md">OVHcloud</a> · <a href="docs/gcp.es.md">Google Cloud</a> · <a href="docs/how-it-works.es.md">Cómo funciona</a> · <a href="CHANGELOG.es.md">Versiones</a></p>

<p align="center"><img src="docs/images/welcome.es.jpg" alt="La página de bienvenida del instalador" width="860"></p>

## Qué hace

- 🧭 **Te guía pantalla a pantalla**, en español o en inglés (empieza en el idioma de tu navegador).
- ☸️ **Prepara tu entorno.** Comprueba tu clúster, o te crea uno: en tu PC (WSL2), en una máquina Linux, en AWS
  (EC2 + k3s, EKS, ROSA) en Azure (VM + k3s, AKS), en OVHcloud (instancia + k3s, MKS) o en Google Cloud (VM + k3s, GKE), con estimación de coste y borrado con un clic; opcionalmente [instala DX en él a continuación](docs/auto-install.es.md), con tu propio nombre de host y un certificado de Let's Encrypt.
- 🚀 **Instala lo que elijas:** Todo, Personalizado o el despliegue **Webinar · Laboratorios prácticos**, en etapas claras:
  0 Pre-requisitos · 1 Base DX · 2 LDAP · 3 Base de datos externa · 4 Asistente de IA · 5 Búsqueda.
- 📦 **Te entrega una instalación lista para ejecutar:** scripts rellenos con tus valores, un RUNBOOK y, para el webinar,
  el guion del presentador en Word.

<table>
<tr>
<td width="50%"><img src="docs/images/environment.es.jpg" alt="Elige dónde crear el entorno"><br><sub><b>Tu entorno</b>: tu PC, una máquina Linux, AWS, Azure u OVHcloud</sub></td>
<td width="50%"><img src="docs/images/aws.es.jpg" alt="Opciones de AWS con estimación de precio"><br><sub><b>AWS</b>: estimación de precio, progreso en directo, bórralo al terminar</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/azure.es.jpg" alt="Opciones de Azure con estimación de precio"><br><sub><b>Azure</b>: una VM con k3s o AKS en tu grupo de recursos, estimación de precio, bórralo al terminar</sub></td>
<td width="50%"><img src="docs/images/ovh.es.jpg" alt="Opciones de OVHcloud con estimación de precio"><br><sub><b>OVHcloud</b>: una instancia con k3s o Managed Kubernetes en tu proyecto de Public Cloud, precio en EUR, bórralo al terminar</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/deployment.es.jpg" alt="Despliegues rápidos"><br><sub><b>Despliegues rápidos</b>: Todo, Personalizado o Webinar · Laboratorios prácticos</sub></td>
<td width="50%"><img src="docs/images/download.es.jpg" alt="Descarga la instalación"><br><sub><b>Descarga</b>: zip, RUNBOOK y el guion del webinar</sub></td>
</tr>
</table>

## ☁️ Crear la infraestructura en la nube

¿Aún no tienes clúster? El instalador puede crearte uno, enseñarte el progreso en directo y borrarlo con un clic al
terminar. Cuesta dinero mientras existe.

| Nube | Opciones | Qué le das al instalador | Guía |
|---|---|---|---|
| **AWS** | EC2 + k3s (una máquina), EKS, ROSA (OpenShift) | Una clave de acceso, usada solo para esa operación | [Entornos en AWS](docs/aws.es.md) |
| **Azure** | VM + k3s (una máquina, como EC2), AKS | Una entidad de servicio con Contributor sobre **un grupo de recursos que ya existe**; todo se crea dentro y etiquetado, y al borrarlo el grupo queda vacío | [Entornos en Azure](docs/azure.es.md) |
| **OVHcloud** 🇪🇺 *Nube soberana europea* | Instancia de Public Cloud + k3s (una máquina, como EC2), Managed Kubernetes (MKS) | Claves de la API (application key, secret y una consumer key limitada a **un proyecto de Public Cloud**); todo se llama `dx-installer-<nombre>` y al borrarlo se eliminan solo esos recursos | [Entornos en Google Cloud](docs/gcp.es.md) | La VM de Compute Engine con k3s y GKE: qué crean en tu proyecto (con el nombre `dx-installer-<nombre>` y etiqueta), la clave de cuenta de servicio o el login de gcloud (y las claves bloqueadas por la organización), precio, borrado |
| [Entornos en OVHcloud](docs/ovh.es.md) |
| **Google Cloud** | VM de Compute Engine + k3s (una máquina, como EC2), GKE Standard | Una clave de cuenta de servicio con roles sobre **un proyecto**, o el login de gcloud del propio instalador si la organización bloquea las claves; todo se llama `dx-installer-<nombre>` (y lleva etiqueta), y al borrarlo se eliminan solo esos recursos | [Entornos en Google Cloud](docs/gcp.es.md) |

Todos te dan un kubeconfig, las StorageClasses que necesita DX (`dx-deploy-rwo` / `dx-deploy-rwx`) y acceso limitado a tu
IP. Después instalas DX con la carpeta generada, igual que en cualquier otro clúster.

## Formas de ejecutar el instalador

La misma página y el mismo motor, de cuatro formas. Elige la que encaje con quien lo usa:

| Forma | Ventajas | Recomendada para |
|-------|----------|------------------|
| **Aplicación de escritorio (Windows)** · [detalles](docs/desktop.es.md) | Un doble clic, ventana propia, *Guardar como* y *Guardar como carpeta* nativos; para generar la instalación no hace falta nada más. Crear entornos en la nube y ejecutar `install.sh` usan el WSL 2 de Windows, que se pide solo en esos pasos (la aplicación explica ahí cómo activarlo; no instala nada por su cuenta) | **Usuarios de Windows que solo quieren probarlo** |
| **Docker / Podman** (`docker run`) | Un comando en cualquier sistema con un motor de contenedores; no se instala nada; todas las herramientas de la nube dentro de la imagen | **Usuarios de Linux y macOS, y pruebas rápidas** |
| **Kubernetes (chart de Helm)** · [detalles](docs/deploy.es.md) | Siempre en marcha, compartido por un equipo, con inicio de sesión, con las funciones de la nube (AWS, Azure, OVHcloud, Google Cloud) en el servidor | **Empresas y partners** |
| **Headless (CLI / librería)** · [detalles](docs/headless.es.md) | Sin página: `node bin/dx-installer.mjs generate --answers` (la imagen o un clon, no npm) o la librería de Node, para pipelines de CI y plantillas de Backstage | **Automatización** |

## Pon en marcha el instalador

**Opción 0 · En Windows, la aplicación de escritorio**: instálala desde la **[Microsoft Store](https://apps.microsoft.com/store/detail/XP9B6T9NHSX1KD)**, o
descarga `dx-installer-wizard-setup-windows-amd64.exe` de las
[releases](https://github.com/europesip/hcl-dx-compose-installer/releases) y ejecútalo (para tu usuario, sin permisos
de administrador). Ver **[Aplicación de escritorio](docs/desktop.es.md)**.


**Opción 1 · En tu máquina Windows o Mac, con Docker**

```bash
docker run --rm -p 8080:8080 ghcr.io/europesip/hcl-dx-compose-installer:2.7.1
```

Después abre http://localhost:8080.

**Opción 2 · En un clúster Kubernetes u OpenShift, con Helm**

```bash
helm upgrade --install dx-installer oci://ghcr.io/europesip/charts/hcl-dx-compose-installer --version 2.7.1 \
  -n dx-installer --create-namespace --set ingress.enabled=true --set ingress.host=installer.example.com \
  --set auth.enabled=true --set auth.username=admin --set auth.password='S3cret!'
```

> 🔒 ¿Accesible desde fuera? Deja `auth.enabled=true`. Todas las opciones del chart y de la imagen:
> **[Docker y Helm](docs/deploy.es.md)**.

## Después, instala DX Compose

Descomprime lo que descargaste y ejecútalo en una máquina con `kubectl` y `helm` apuntando a tu clúster:

```bash
unzip dx-compose-install.zip && cd dx-install && ./install.sh     # o, para el webinar: ./prepare.sh y después ./demo.sh
```

## 🎬 Webinar y laboratorios

El despliegue **Webinar · Laboratorios prácticos (12 nov 2026)** reproduce el webinar de HCL de ese día para que
practiques sus laboratorios en tu propio entorno: `prepare.sh` antes de la sesión, después `demo.sh` con las etapas 0 a
5, y el guion del presentador en Word y PDF.

- 📺 **El webinar oficial de HCL**: [Deploy HCL DX Compose in Minutes](https://www.youtube.com/watch?v=3_Ayv9HaslQ)
- 🧪 **Cada laboratorio en un vídeo**: [Deploy HCL DX Compose in Minutes: Hands-On Labs by EUROPESIP](https://www.youtube.com/playlist?list=PLZPHCOJUvpGo).
  En esa lista se irán añadiendo vídeos nuevos de funciones avanzadas que no se ven en el webinar (por ejemplo HCL DX
  Leap o Foundry).
- 📁 **Los ficheros, la presentación y el vídeo del webinar**: [Showroom de HCL DX Compose](https://github.com/europesip/hcl-dx-compose-showroom)

## 🔒 Seguridad

Introducir credenciales de la nube o de otros sistemas (registro de HCL, OpenRouter, Red Hat, AWS, Azure, OVHcloud, Google Cloud) siempre es un riesgo,
y más en una herramienta de terceros. Lo sabemos, y por eso:

- **El código es público y de código abierto** (AGPL-3.0): cualquiera puede comprobar que las credenciales no se envían ni se guardan
  en ninguna parte.
- **La instalación se genera en tu navegador.** Los valores del registro, de OpenRouter y las contraseñas no salen de
  él; van a los scripts de tu zip.
- **Las credenciales de AWS, Azure, OVHcloud, Google Cloud y Red Hat solo van a tu propio instalador**, para la operación que pidas: nunca a disco ni
  a los logs.
- **Puedes limitar su salida a Internet:** sin las funciones de AWS, el pod (NetworkPolicy) o el contenedor no se
  conecta a nada.
- **Usa la imagen original** (`ghcr.io/europesip/hcl-dx-compose-installer`) o constrúyela desde el código.
- **Buena práctica:** usa credenciales efímeras, o rótalas al acabar la instalación.

Todo el detalle: **[Seguridad del instalador](docs/security.es.md)**.

## Preguntas frecuentes

- **¿Sirve para producción?** No: pruebas de concepto, desarrollo y pruebas.
- **¿No tienes Kubernetes?** El instalador lo crea. Lo recomendado es WSL2 en tu PC: 24 GB de RAM y 8 núcleos.
- **¿La nube cuesta dinero?** Sí, desde ~0,89 USD/hora en AWS, ~1,37 USD/hora en Azure, ~0,41 EUR/hora en OVHcloud y ~0,86 EUR/hora en Google Cloud. Bórralo desde la página al terminar.
- **¿Se envían mis credenciales a algún sitio?** No: ver [Seguridad](docs/security.es.md).

Más preguntas: **[Preguntas frecuentes](docs/faq.es.md)**. Si algo falla: **[Errores frecuentes](docs/troubleshooting.es.md)**.

## Saber más

| | |
|---|---|
| [Requisitos](docs/requirements.es.md) | Qué necesitas para ejecutar el instalador y la instalación que genera: clúster, almacenamiento, tamaño, herramientas, cuentas |
| [Docker y Helm](docs/deploy.es.md) | Todas las opciones para ejecutar el instalador, la autenticación, qué hacer con la descarga |
| [Entornos de AWS](docs/aws.es.md) | Qué crea cada opción de AWS, su precio, cómo borrarla, ROSA y tu cuenta de Red Hat |
| [Entornos de Azure](docs/azure.es.md) | La VM de Azure con k3s y AKS: qué crean en tu grupo de recursos, la entidad de servicio (Contributor sobre ese grupo), precio, borrado |
| [Entornos en Google Cloud](docs/gcp.es.md) | La VM de Compute Engine con k3s y GKE: qué crean en tu proyecto (con el nombre `dx-installer-<nombre>` y etiqueta), la clave de cuenta de servicio o el login de gcloud (y las claves bloqueadas por la organización), precio, borrado |
| [Entornos en OVHcloud](docs/ovh.es.md) | La instancia de OVHcloud con k3s y Managed Kubernetes: qué crean en tu proyecto de Public Cloud (con el nombre `dx-installer-<nombre>`), las claves de la API, precio, borrado |
| [Directorio](docs/directory.es.md) | Etapa 2: el OpenLDAP de demo, tu LDAP o tu Active Directory; la contraseña de bind, la prueba de conexión, Keycloak y el grupo de administradores |
| [CI/CD avanzado: OpenBao](docs/openbao.es.md) | Gestor de secretos OpenBao, Argo CD y el DX Delivery Operator: desbloqueo, y por qué cambiar una contraseña de DX necesita un helm upgrade |
| [Software de terceros](docs/third-party.es.md) | OpenLDAP, PostgreSQL, LiteLLM, MCP, OpenBao, Argo CD y Keycloak: las peculiaridades y trucos encontrados en el laboratorio |
| [Seguridad](docs/security.es.md) | Adónde va cada credencial, salida a Internet limitada, la imagen original, buenas prácticas |
| [Cómo funciona](docs/how-it-works.es.md) | Tus datos, el código, desarrollo y CI |
| [Aplicación de escritorio para Windows](docs/desktop.es.md) | La aplicación de Windows: la página y la generación de la carpeta dentro de la aplicación, las funciones de la nube en WSL 2, datos, desinstalación, firma |
| [Exportar e importar la configuración](docs/config-file.es.md) | Valores por defecto que rellenan el paso 4 y las pantallas de la nube (secretos en el Administrador de credenciales de Windows en la aplicación de escritorio); tus respuestas en `dx-installer-config.json`: a otro PC o a un compañero, o con la línea de comandos; los secretos solo si los pides, cifrados con una frase de paso |
| [Modo headless](docs/headless.es.md) | El motor como librería de Node y herramienta de línea de comandos, sin la página web: para una plantilla de Backstage, un job de CI o un script |
| [Cómo trabajamos](docs/workflow.es.md) | Issues, el tablero del proyecto, pull requests y especificaciones |
| [Laboratorios de HCL DX Compose](https://github.com/europesip/hcl-dx-compose-labs) | Las guías para aprender cada paso a mano |
| [Showroom de HCL DX Compose](https://github.com/europesip/hcl-dx-compose-showroom) | Los ficheros, la presentación y el vídeo del webinar «Deploy HCL DX Compose in Minutes» (12/11/2026), generados por este instalador |
| [ÓRBITA](https://github.com/europesip/orbita) | Una intranet para HCL DX Compose que el instalador puede añadir |

Las contribuciones son bienvenidas: abre un issue o un pull request.

## Contribuir

Las contribuciones son bienvenidas: avisos de errores, ideas, documentación y pull requests. Empieza por una issue
(los formularios son especificaciones cortas) y sigue **[CONTRIBUTING.es.md](CONTRIBUTING.es.md)** para la
preparación, las pruebas y el flujo de pull requests. Todas las personas siguen el
[Código de conducta](CODE_OF_CONDUCT.md). Los problemas de seguridad se comunican en privado: consulta
[SECURITY.md](SECURITY.md).

## Licencia y contacto

Copyright (c) 2026 EUROPESIP (Europe SIP Communications, S.L.). Licencia
[GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`) · [NOTICE](NOTICE). Las versiones hasta la
2.16.0 se publicaron con licencia MIT y la mantienen. HCL, HCL Digital Experience y HCL DX Compose son marcas de HCL
Technologies; este proyecto no es un producto de HCL.

**Los ficheros que genera son tuyos:** la carpeta `dx-install/`, sus scripts, valores y RUNBOOK se pueden usar, cambiar y compartir en las condiciones que elijas (permiso adicional en [NOTICE](NOTICE)).

**Qué significa la AGPL para ti:** usar el instalador (la imagen, el chart o la aplicación de escritorio) para tus
propias instalaciones no te obliga a publicar nada. Si lo modificas y lo distribuyes, o ofreces la versión
modificada a otras personas a través de la red, debes publicar tu código fuente con la misma licencia.

**Atribución:** cualquier copia o redistribución de este código, modificado o no (también si se rehace con herramientas de IA), debe mantener el aviso de copyright (`Copyright (c) 2026 EUROPESIP`), el texto de la licencia AGPL-3.0 y el fichero NOTICE.

**EUROPESIP** · https://www.europesip.com · info@europesip.com
