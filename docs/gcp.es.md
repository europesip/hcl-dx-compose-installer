# Entornos en Google Cloud

[English](gcp.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

El instalador puede crear el entorno de Kubernetes para HCL DX Compose en **Google Cloud**, junto a AWS, Azure y
OVHcloud: una máquina virtual de **Compute Engine** con k3s (el equivalente de EC2 y de la VM de Azure) o un clúster de
**Google Kubernetes Engine (GKE Standard)** (el equivalente de EKS y AKS). En la página: *No tengo Kubernetes* › *En la
nube: Google Cloud*.

![Opciones de Google Cloud con una estimación del precio](images/gcp.es.jpg)

## Qué crea cada opción

| Script | Qué crea | Precio aprox. (europe-southwest1, EUR sin IVA) |
|---|---|---|
| `vm-create.sh` | una VM n2-standard-16 (16 vCPU, 64 GB, Ubuntu 24.04, disco persistente balanceado de 200 GB) con k3s, Helm, Longhorn y las StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; su propia red VPC y subred, dos reglas de cortafuegos y una IP externa estática; DX en `dx-demo.<IP>.nip.io` | ~0,86 EUR/hora · ~20,6 EUR/día · ~626 EUR/mes |
| `gke-create.sh` | un clúster zonal de GKE Standard con 2 nodos n2-standard-8 en su propia red VPC, Persistent Disk CSI (`dx-deploy-rwo`, pd-balanced), un servidor NFS sobre un disco persistente de 150 GB (`dx-deploy-rwx`), Traefik detrás de un balanceador público de Google Cloud, un kubeconfig propio | ~0,99 EUR/hora · ~23,7 EUR/día · ~720 EUR/mes |

Cuestan dinero mientras existen: bórralos al terminar. Un mes son 24×7; la página muestra el coste por hora, por día y
por mes del tipo de máquina elegido. Los precios son los de uso bajo demanda en **europe-southwest1 (Madrid)** del
catálogo de Cloud Billing (noviembre de 2026, EUR sin IVA), sin transferencia de datos y sin el descuento por uso
continuado que Google Cloud aplica solo a las máquinas que funcionan la mayor parte del mes. La estimación de GKE
incluye la tarifa de gestión del clúster (~0,09 EUR/hora); el crédito del nivel gratuito de GKE cubre esa tarifa para un
clúster zonal por cuenta de facturación. El importe real lo fija Google Cloud.

**Tipos de máquina, regiones y cuotas.** Los valores por defecto (16 vCPU y 64 GB en total) dejan sitio para la
instalación más grande que puede generar el instalador, con todas las etapas y extras; la página avisa si se elige un
tipo más pequeño. La página ofrece las regiones europeas (Madrid por defecto; Bélgica, Fráncfort, Países Bajos, París,
Milán, Finlandia, Londres); los scripts admiten cualquier región (`REGION`) y usan su primera zona disponible (`ZONE`
para elegirla). Un proyecto nuevo tiene cuotas pequeñas: el botón *Comprobar* muestra la cuota de vCPU libre de la
región, y la página avisa si la opción necesita más. Revisa también `CPUS_ALL_REGIONS` y `SSD_TOTAL_GB` (los discos
balanceados cuentan como SSD: 200 GB para la VM, ~350 GB para GKE más los volúmenes de DX) en *IAM y administración ›
Cuotas*. La prueba gratuita no permite subir cuotas: el proyecto necesita una cuenta de facturación.

## Un proyecto, nombres y etiquetas

Todo va a **un proyecto de Google Cloud que ya existe**, con facturación y la **API de Compute Engine** activadas (y la
**API de Kubernetes Engine** para GKE):

```bash
gcloud services enable compute.googleapis.com container.googleapis.com --project <id del proyecto>
```

Cada recurso que crean los scripts **se llama `dx-installer-<nombre>`** y, donde Google Cloud tiene etiquetas, lleva la
etiqueta **`dx-installer=<nombre>`**: la VM, su disco y su IP externa; la red VPC, su subred y las reglas de cortafuegos
(`dx-installer-<nombre>-ssh-api`, `-web`); el clúster de GKE, cuyos nodos son `gke-dx-installer-<nombre>-…`, y los discos
persistentes de los volúmenes (la etiqueta es un parámetro de la StorageClass `dx-deploy-rwo`). El entorno nunca usa la
red `default`. Los scripts de borrado eliminan **solo lo que lleva exactamente ese nombre o esa etiqueta**, más las
reglas de cortafuegos de la red `dx-installer-<nombre>` (creadas por los scripts o por GKE para sus nodos y su
balanceador) y las piezas del balanceador del Service de Traefik (que GKE llama `a<uid del service>`): nada más del
proyecto se toca nunca.

## Acceso

La identidad solo necesita roles **sobre ese proyecto**: **Compute Admin** para la VM; para GKE también **Kubernetes
Engine Admin** y **Service Account User** (los nodos funcionan con la cuenta de servicio por defecto de Compute Engine).
La VM se ejecuta **sin cuenta de servicio**: no llama a ninguna API de Google Cloud.

| Forma | Dónde | Cómo |
|---|---|---|
| **Una clave de cuenta de servicio** | la página (pega el JSON o carga el fichero), o `GCP_KEY_FILE=<fichero>` para los scripts | En la página la clave solo va al servidor del propio instalador, para la operación que pidas: se activa en una carpeta de configuración de gcloud propia de ese trabajo (`CLOUDSDK_CONFIG`), el fichero de la clave que se escribe allí se borra en el acto y la carpeta al terminar el trabajo; se enmascara en el registro y el instalador nunca la guarda. Los scripts nunca cambian tu propia configuración de gcloud: una clave se activa en una carpeta temporal |
| **Tu login de gcloud** | los scripts en tu propia máquina | `gcloud auth login` antes de ejecutarlos |
| **El login de gcloud del propio instalador** | la página, solo si su administrador lo permite | Arranca el servidor con `GCP_CLI_LOGIN=true` tras un `gcloud auth login` en esa máquina (`CLOUDSDK_CONFIG` si no es `~/.config/gcloud`). Desactivado por defecto: cualquiera que pueda abrir la página podría usar ese login |

```bash
gcloud iam service-accounts create dx-installer --project <id del proyecto>
for r in roles/compute.admin roles/container.admin roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding <id del proyecto> --member serviceAccount:dx-installer@<id del proyecto>.iam.gserviceaccount.com --role $r
done
gcloud iam service-accounts keys create key.json --iam-account dx-installer@<id del proyecto>.iam.gserviceaccount.com
```

**Las claves de cuenta de servicio suelen estar bloqueadas.** Las organizaciones creadas desde 2024 tienen la política
segura por defecto `iam.managed.disableServiceAccountKeyCreation` (o la antigua `iam.disableServiceAccountKeyCreation`):
el último comando falla entonces. No debilites la política para esto; en su lugar:

- ejecuta los scripts **en tu máquina** con tu propio `gcloud auth login` (o la aplicación de escritorio, cuyas
  herramientas de WSL incluyen gcloud);
- o ejecuta el instalador con **su propio login de gcloud** (`GCP_CLI_LOGIN=true`), por ejemplo un contenedor que arranca
  el administrador tras `gcloud auth login`, al que solo llegan las personas autorizadas;
- o, como mejora futura que el instalador aún no ofrece, **Workload Identity Federation**: el pod del instalador
  obtendría tokens de Google de vida corta a partir de su propia identidad de Kubernetes, sin ninguna clave.

El botón *Comprobar* de la página muestra el proyecto, su número (acortado), la identidad, la cuota de vCPU libre de la
región y si se puede usar GKE, antes de crear nada.

## Red y acceso

- **VM:** la regla de cortafuegos `dx-installer-<nombre>-ssh-api` permite SSH (22) y la API de Kubernetes (6443) **solo
  desde las IP que indiques** (se rellena tu IP pública) **y la IP pública del propio instalador**, que la necesita para
  SSH; la regla `-web` abre 80 y 443 (DX) y ping a todo el mundo. La subred es `10.100.0.0/20` (`SUBNET_CIDR`), fuera de
  las redes de pods y servicios de k3s. La clave SSH solo está en los metadatos de esa VM (las claves de todo el proyecto
  están bloqueadas para ella y OS Login desactivado para ella); el usuario es `dxadmin`.
- **GKE:** la API de Kubernetes solo acepta las mismas IP (**master authorized networks**); el balanceador de Traefik
  (80, 443) es público. VPC nativa (alias IP) en la red `dx-installer-<nombre>`, nodos Container-Optimized OS con
  Shielded VM, canal de versiones regular.
- El kubeconfig funciona desde fuera sin gcloud: el certificado de k3s incluye la IP externa de la VM; para GKE contiene
  el token de una cuenta de servicio `cluster-admin` que el script crea en el clúster (`kube-system/dx-installer-admin`),
  así que no necesita ni gcloud ni `gke-gcloud-auth-plugin`. Guárdalo bien y borra el clúster al terminar.

## Almacenamiento

| | VM (k3s) | GKE |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, una réplica, en el disco de 200 GB | Persistent Disk (`pd.csi.storage.gke.io`, pd-balanced, `WaitForFirstConsumer`, etiqueta `dx-installer=<nombre>`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS dentro del nodo) | Un servidor NFS dentro del clúster ([nfs-ganesha server provisioner](https://github.com/kubernetes-sigs/nfs-ganesha-server-and-external-provisioner) 1.8.0, NFSv4.1) cuyos datos están en un disco persistente de 150 GB (`NFS_GB`); cada volumen RWX es una carpeta suya |

**¿Por qué no Filestore?** Filestore, el NFS gestionado de Google Cloud, empieza en 1 TiB (HDD básico; 2,5 TiB en SSD),
demasiado para una prueba de concepto. El servidor NFS dentro del clúster es el mismo que usa la opción MKS de OVHcloud.
Un servidor NFS nuevo mantiene un periodo de gracia de unos 90 segundos tras arrancar, en el que las primeras escrituras
esperan; el script de creación lo espera en su prueba. El servidor NFS es un único pod: si su nodo cae, los volúmenes
RWX esperan a que vuelva (válido para una prueba de concepto, no para producción). Los dos scripts de creación prueban las
clases antes de terminar: dos pods comparten un volumen RWX (y uno RWO en GKE).

## Desde tu propia máquina

Los scripts que ejecuta la página están en [`server/gcp`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/gcp)
(la página también los ofrece en un zip). Necesitan el Google Cloud CLI (`gcloud`; para GKE también su
`gke-gcloud-auth-plugin`: `gcloud components install gke-gcloud-auth-plugin`), ssh y ssh-keygen (VM), kubectl y helm
(GKE), curl y python3:

```bash
cd server/gcp
gcloud auth login
NAME=dx-compose-poc GCP_PROJECT=<id del proyecto> REGION=europe-southwest1 ./vm-create.sh    # o gke-create.sh
NAME=dx-compose-poc GCP_PROJECT=<id del proyecto> REGION=europe-southwest1 ./vm-destroy.sh   # borra todo lo que se llama dx-installer-NAME
```

| Variable | Por defecto | |
|---|---|---|
| `NAME` | `dx-compose-poc` | De 3 a 32 minúsculas, dígitos y guiones (GKE: como mucho 27, el nombre del clúster tiene un límite de 40 caracteres); cada recurso se llama `dx-installer-<NAME>` |
| `GCP_PROJECT` | (obligatorio) | El id del proyecto |
| `REGION` / `ZONE` | `europe-southwest1` / su primera zona disponible | |
| `MACHINE_TYPE` | `n2-standard-16` (VM) / `n2-standard-8` (nodos de GKE) | |
| `DISK_GB` (VM) | `200` | disco persistente balanceado |
| `NODES`, `NODE_DISK_GB`, `NFS_GB`, `K8S_VERSION` (GKE) | `2`, `100`, `150`, la de GKE por defecto | |
| `SUBNET_CIDR` | `10.100.0.0/20` | |
| `ALLOWED_CIDR` | — | CIDR separados por comas que pueden llegar a SSH y a la API de Kubernetes (siempre se añade la IP de la máquina que ejecuta el script) |
| `GCP_KEY_FILE` / `GCP_SA_KEY` | — | Una clave de cuenta de servicio (fichero / su contenido) en lugar de tu login de gcloud |
| `OUT` | `./gcp-<nombre>` | Dónde se escriben el kubeconfig, la clave SSH y README.txt |

`gke-create.sh` se puede volver a ejecutar sobre un clúster que creó él (etiqueta `dx-installer=NAME`) cuya
preparación se quedó a medias: se salta la creación y termina el resto.

## Borrarlo

Desde la página (*Borrar todo ahora*, o *¿Creaste un entorno antes y quieres borrarlo?*) o con `vm-destroy.sh` /
`gke-destroy.sh`. El borrado de la VM elimina la VM (su disco va con ella), cualquier disco con la etiqueta
`dx-installer=<nombre>`, la IP externa, las reglas de cortafuegos, la subred y la red VPC, y comprueba que no queda nada
llamado `dx-installer-<nombre>` ni con la etiqueta `dx-installer=<nombre>`. El borrado de GKE elimina primero, dentro del
clúster, los services LoadBalancer, los namespaces de las cargas de trabajo y cada reclamación de volumen (así GKE borra
el balanceador y los discos persistentes), después el clúster (con sus nodos), cualquier pieza del balanceador o disco
etiquetado que quede, las reglas de cortafuegos de la red (incluidas las de GKE), la subred y la red, y vuelve a
comprobar. Si la API de Kubernetes ya no acepta tu IP, primero la añade a las master authorized networks. Si se
interrumpe, vuelve a ejecutarlo con la misma carpeta `OUT`: guarda el nombre y la IP del balanceador en `OUT/.lb-name`
y `OUT/.lb-ip`.

## Probado

europe-southwest1 (Madrid), noviembre de 2026, con el Google Cloud CLI 594.0.1: la VM (k3s 1.35, prueba RWX de Longhorn,
kubeconfig desde fuera, ~5 min en crearse, ~3,5 min en borrarse) y GKE 1.36 (2 × n2-standard-8, volúmenes de Persistent
Disk y NFS compartidos entre nodos, IP pública del balanceador, ~10 min en crearse, ~7-8 min en borrarse), creados y
borrados con sus scripts y desde la página, sin dejar nada con su nombre o etiqueta en el proyecto. La etapa 0 de una
carpeta generada (detección de Traefik, namespaces, CA, OpenLDAP en un volumen persistente) funcionó en los dos. Las
pruebas están en la pull request de [#65](https://github.com/europesip/hcl-dx-compose-installer/issues/65).
