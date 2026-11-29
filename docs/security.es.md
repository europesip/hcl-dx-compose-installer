# Seguridad del instalador

[English](security.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

Introducir credenciales de acceso a la nube o a otros sistemas (el registro de HCL, OpenRouter, Red Hat, AWS, Azure, OVHcloud, Google Cloud…) es
**siempre un riesgo de seguridad**, y más en un producto de terceros como este asistente. En EUROPESIP somos conscientes
de ello. Por eso el código del instalador es **público y de código abierto** ([AGPL-3.0](https://github.com/europesip/hcl-dx-compose-installer/blob/main/LICENSE)): cualquiera puede comprobar qué
hace con cada valor, y que nada se envía ni se guarda donde no debe.

## Adónde va cada valor

| Lo que escribes | Adónde va | ¿Se guarda? |
|---|---|---|
| Usuario y CLI secret del registro de HCL, clave de OpenRouter, contraseñas, Oracle | **A ninguna parte.** La instalación se genera en tu navegador y los valores se escriben en los scripts del zip que descargas | No. La página recuerda tus elecciones en tu navegador, nunca las credenciales |
| La contraseña de bind de tu LDAP / Active Directory | **No se escribe en el instalador** y nunca se guarda en el zip: `install.sh` la pide (o lee `DIR_BIND_PASSWORD`) y crea el Secret de Kubernetes; con OpenBao se guarda allí. Ver [Directorio](directory.es.md) | En un Secret de Kubernetes (o en OpenBao), dentro de tu clúster |
| Las mismas credenciales con **Usar el gestor de secretos (OpenBao)** | **No se escriben en el instalador** (solo el usuario de Harbor). El operador las da de alta en OpenBao o cuando `install.sh` las pide; External Secrets Operator crea los Secrets de Kubernetes. Ver [CI/CD avanzado: OpenBao](openbao.es.md) | En OpenBao, dentro de tu clúster |
| Claves de AWS, token o cuenta de servicio de Red Hat | Solo al **servidor de este instalador** (el contenedor o pod que tú ejecutas), y solo cuando le pides crear o borrar un entorno de AWS. Se las pasa al CLI de AWS / ROSA para esa operación | No. Nunca en disco ni en los logs; se enmascaran en la salida y se olvidan al terminar la operación |
| Entidad de servicio de Azure (tenant, ID de cliente, secreto de cliente) | Solo al **servidor de este instalador**, cuando compruebas el acceso o le pides crear o borrar un entorno de Azure. Se la pasa al Azure CLI para esa operación | El instalador no: se enmascara en la salida. El Azure CLI guarda el acceso de esa operación en una carpeta propia, en el directorio de trabajo del servidor (un `emptyDir` en el chart), que se borra al terminar la operación |
| Claves de la API de OVHcloud (application key, application secret, consumer key) y el id del proyecto | Solo al **servidor de este instalador**, cuando compruebas el acceso o le pides crear o borrar un entorno de OVHcloud. Se las pasa a `server/ovh/ovh.py` (el cliente de la API de OVHcloud) solo en el entorno de ese proceso | No. Nunca en disco ni en los logs; se enmascaran en la salida (también el id del proyecto) y se olvidan al terminar la operación. El usuario temporal de OpenStack que crean los scripts de la instancia para el grupo de seguridad se borra al terminar el script |
| Clave de cuenta de servicio de Google Cloud (JSON) y el id del proyecto | Solo al **servidor de este instalador**, cuando compruebas el acceso o le pides crear o borrar un entorno de Google Cloud. Se la pasa a gcloud para esa operación, en el entorno de ese proceso | El instalador no: se enmascara en la salida. gcloud guarda el acceso de esa operación en una carpeta de configuración propia (`CLOUDSDK_CONFIG`) en el directorio de trabajo del servidor (un `emptyDir` en el chart); el fichero de la clave que se escribe allí para `gcloud auth activate-service-account` se borra en el acto, y la carpeta al terminar la operación |

Puedes comprobarlo tú mismo:
- La página se sirve con una Content-Security-Policy con `connect-src 'self'`: el navegador bloquea cualquier petición a
  un servidor que no sea el propio instalador. Las herramientas de desarrollo de tu navegador (pestaña Red) muestran
  cada petición.
- El servidor es un único fichero, [`server/index.mjs`](https://github.com/europesip/hcl-dx-compose-installer/blob/main/server/index.mjs), y los scripts de AWS, Azure, OVHcloud y Google Cloud están en
  [`server/aws`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/aws) [`server/azure`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/azure) [`server/ovh`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/ovh) y [`server/gcp`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/gcp).

## Ejecutarlo con la salida a Internet limitada

El instalador solo necesita conectarse a Internet para las funciones de AWS, Azure, OVHcloud y Google Cloud. Sin ellas, nada sale de él.

- **Kubernetes:** `--set aws.enabled=false --set azure.enabled=false --set ovh.enabled=false --set gcp.enabled=false --set networkPolicy.enabled=true`. La NetworkPolicy del chart no permite
  entonces **ningún tráfico de salida**: el pod no puede conectarse a ningún sitio. Con las funciones de AWS, Azure, OVHcloud o Google Cloud
  activas, permite solo DNS y HTTPS, SSH y 6443 (las APIs de la nube, la nueva instancia o VM y su API de Kubernetes).
- **Docker:** `-e AWS_ENABLED=false -e AZURE_ENABLED=false -e OVH_ENABLED=false -e GCP_ENABLED=false` oculta las funciones de la nube y el servidor no abre ninguna conexión. También puedes
  bloquear el tráfico de salida del contenedor con tu cortafuegos.
- **Aún más estricto:** crea el entorno de la nube desde tu propia máquina con los scripts ([AWS](aws.es.md), [Azure](azure.es.md), [OVHcloud](ovh.es.md), [Google Cloud](gcp.es.md)), y usa la página solo
  para generar la instalación.

## Usa la imagen original

Usa solo la imagen oficial, **`ghcr.io/europesip/hcl-dx-compose-installer`**, publicada por las GitHub Actions de este
repositorio. Fija una versión (`:2.5.0`) o su digest. Si lo prefieres, constrúyela tú desde el código fuente:

```bash
git clone https://github.com/europesip/hcl-dx-compose-installer.git && cd hcl-dx-compose-installer
docker build -t dx-installer . && docker run --rm -p 8080:8080 dx-installer
```

## Buena práctica: credenciales efímeras, rotadas después

| Credencial | Recomendado |
|---|---|
| **AWS** | Credenciales temporales (un session token de AWS IAM Identity Center o de `aws sts get-session-token`), o un usuario IAM creado solo para esto y borrado después |
| **Azure** | Una entidad de servicio creada solo para esto, con el rol Contributor únicamente sobre el grupo de recursos y un secreto que caduque pronto (`az ad sp credential reset --years 1` o menos), borrada después |
| **OVHcloud** | Una aplicación de la API y una consumer key creadas solo para esto, limitadas a `/cloud/project/<id>/*` y con validez corta (un día), revocadas después |
| **Google Cloud** | Ninguna clave si puedes (tu propio `gcloud auth login` con los scripts, o el login de gcloud del propio instalador); si no, una cuenta de servicio creada solo para esto, con roles únicamente sobre el proyecto, y su clave borrada después (`gcloud iam service-accounts keys delete`) |
| **Red Hat** | El código de dispositivo (no hay que pegar nada), o una cuenta de servicio creada solo para esto y borrada con el clúster |
| **OpenRouter** | Una clave solo para esta PoC, con límite de gasto, borrada al terminar |
| **Registro de HCL** | Regenera tu CLI secret en hclcr.io al terminar (y actualiza después el pull secret `regcred` del clúster) |
| **Contraseñas del lab** | Cámbialas después de la instalación, o borra el entorno al terminar la PoC |

El zip que descargas contiene las credenciales en texto plano (tiene que llevarlas para instalar): guárdalo en privado y
bórralo cuando ya no lo necesites. El guion de Word del webinar las oculta por defecto.

## Webinar: los secretos de la base cifrados con SOPS

El webinar puede tener el pull secret y wpsadmin cifrados con [SOPS](https://github.com/getsops/sops) y
[age](https://github.com/FiloSottile/age), como estarían en un repositorio Git (opción *SOPS: secretos cifrados* en
*Tus datos*).

- **Solo se piden claves públicas** (`age1…`), una o varias (una por persona, con un nombre opcional). Una clave pública
  solo sirve para cifrar; cada persona descifra con su propia clave privada (`~/.config/sops/age/keys.txt`), que nunca
  pasa por el asistente. Si se pega una clave privada por error (`AGE-SECRET-KEY-1…`), se rechaza.
- El asistente escribe `.sops.yaml` y los comandos; **prepare.sh cifra** `lab-base/secret-harbor.yaml` y
  `lab-base/secrets.yaml` con el `sops` de verdad en tu equipo (tiene que estar instalado). Hasta entonces, los ficheros
  del zip están en texto plano, como siempre.
- El paso 1-1 los descifra: el pull secret al vuelo (`sops -d … | kubectl apply -f -`) y wpsadmin en su sitio.
- Para añadir o quitar a alguien: cambia la lista de `.sops.yaml` y ejecuta `sops updatekeys -y` sobre cada fichero
  cifrado. Si quitas a alguien, rota también los secretos. Guarda una copia de tu clave privada: sin ella, los ficheros
  no se pueden descifrar.

En el webinar, el login en el Harbor de HCL (paso 0-3) solo lleva el usuario en la línea de comandos: Helm pide el CLI
secret, que no se ve ni queda escrito en RUNBOOK.md ni en demo.sh.

## Protege la página

Si el instalador es accesible desde fuera de tu máquina, activa su usuario y contraseña: `auth.enabled=true` en el chart,
o `AUTH_USER` / `AUTH_PASSWORD` en Docker. Ver [Docker y Helm](deploy.es.md).

## Avisar de un problema

¿Has encontrado un problema de seguridad? Escribe a info@europesip.com en lugar de abrir un issue público.
