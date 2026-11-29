# Entornos de Azure

[English](azure.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

El instalador puede crear el entorno de Kubernetes para HCL DX Compose en **Microsoft Azure**, junto a AWS: una
máquina virtual con k3s (el equivalente de la opción EC2) o un clúster de **Azure Kubernetes Service (AKS)** (el
equivalente de EKS). En la página: *No tengo Kubernetes* › *En la nube: Azure*.

![Opciones de Azure con estimación de precio](images/azure.es.jpg)

## Qué crea cada opción

| Script | Qué crea | Precio aprox. (West Europe) |
|---|---|---|
| `vm-create.sh` | una VM Standard_D16s_v7 (16 vCPU, 64 GiB, Ubuntu 24.04, 200 GB Premium SSD) con k3s, Helm, Longhorn y las StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; su propia red virtual, un grupo de seguridad de red y una IP pública estática; DX en `dx-demo.<IP>.nip.io` | ~1,37 USD/hora · ~33 USD/día · ~1.000 USD/mes |
| `aks-create.sh` | AKS (plano de control en el nivel gratuito) con 2 × Standard_D8s_v7, Azure Disk CSI (`dx-deploy-rwo`, Premium SSD), Azure Files CSI (`dx-deploy-rwx`, recursos compartidos NFS Premium), Traefik detrás de un balanceador público de Azure y un kubeconfig propio | ~1,45 USD/hora · ~35 USD/día · ~1.057 USD/mes |

Cuestan dinero mientras existen: bórralos al terminar. Un mes es 24×7; la página muestra el coste por hora, por día y
por mes del tamaño elegido. Son precios de pago por uso de Linux en West Europe (precios minoristas de Azure,
noviembre de 2026) sin impuestos ni transferencia de datos; el importe real lo fija Azure.

**Tamaños.** Los valores por defecto (16 vCPU y 64 GiB en total) dejan margen para la instalación más grande que el
instalador puede generar, con todas las etapas y extras; la página avisa si se elige un tamaño menor. Comprueba que tu
suscripción tiene cuota para la familia (la Dsv7 por defecto: 16 vCPU para la VM, 16 para AKS) en la ubicación del
grupo de recursos: `az vm list-usage -l westeurope -o table`. Algunas suscripciones no pueden usar todos los tamaños
en todas las ubicaciones (`az vm list-skus -l westeurope --size Standard_D16s_v7 -o table` muestra las restricciones).

## Un grupo de recursos, mínimo privilegio

Todo va en **un grupo de recursos que ya existe**, indicado en la página (o `RESOURCE_GROUP`). Los scripts nunca crean
ni borran grupos de recursos propios, así que la identidad que los ejecuta solo necesita el **rol Contributor sobre
ese grupo de recursos** (nada a nivel de suscripción):

```bash
az group create -n rg-dx-poc -l westeurope                     # una vez, alguien con permisos en la suscripción
az ad sp create-for-rbac -n dx-installer-poc --role Contributor \
  --scopes /subscriptions/<id-de-suscripción>/resourceGroups/rg-dx-poc
```

Cada recurso lleva la etiqueta `dx-installer=<nombre>`, que es como lo encuentran los scripts de borrado. AKS guarda
sus nodos, sus discos, los recursos compartidos de ficheros y el balanceador en su **grupo de recursos de nodos** (por
defecto `<grupo-de-recursos>-<nombre>-nodes`, `NODE_RESOURCE_GROUP` para cambiarlo). Ese grupo lo crea AKS y lo borra
con el clúster; la entidad de servicio no necesita permisos sobre él.

## Acceso

| Forma | Dónde | Cómo |
|---|---|---|
| **Entidad de servicio** (recomendada) | la página, o las variables `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | Creada como arriba. En la página el secreto solo va al servidor del propio instalador, para la operación que pidas: el Azure CLI guarda ese acceso en una carpeta propia del trabajo, que se borra al terminar; se enmascara en el log y el instalador nunca lo guarda |
| **Tu login del Azure CLI** | los scripts en tu propia máquina | `az login` antes de ejecutarlos |
| **El login del Azure CLI del instalador** | la página, solo si su administrador lo permite | Arranca el servidor con `AZURE_CLI_LOGIN=true` después de un `az login` en esa máquina (`AZURE_CONFIG_DIR` si no es `~/.azure`). Desactivado por defecto: cualquiera que abra la página podría usar ese login |

`AZURE_SUBSCRIPTION_ID` (el campo *Suscripción*) elige la suscripción; vacío, la suscripción por defecto del acceso.
El botón *Comprobar* de la página muestra la suscripción, el grupo de recursos y su ubicación antes de crear nada.

## Red y acceso

- **VM:** el grupo de seguridad de red permite SSH (22) y la API de Kubernetes (6443) **solo desde las IP que indiques**
  (se rellena tu IP pública) **y la IP pública del propio instalador**, que la necesita para el SSH; los puertos 80 y
  443 (DX) quedan abiertos a todos. La red virtual es `10.100.0.0/16` (`VNET_CIDR`), fuera de las redes de pods y
  servicios de k3s.
- **AKS:** la API de Kubernetes solo acepta esas mismas IP (`--api-server-authorized-ip-ranges`); el balanceador de
  Traefik (80, 443) es público. Azure CNI overlay, red virtual gestionada.
- El kubeconfig funciona desde fuera sin el Azure CLI: el certificado de k3s incluye la IP pública de la VM; en AKS
  contiene las credenciales de administrador del clúster (un certificado de cliente), así que guárdalo bien y borra el
  clúster al terminar.

## Almacenamiento

| | VM (k3s) | AKS |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, una réplica | Azure Disk (`disk.csi.azure.com`, Premium SSD, `WaitForFirstConsumer`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS dentro del nodo) | Azure Files NFS (`file.csi.azure.com`, `protocol: nfs`, Premium): permisos POSIX, como EFS en EKS. Cada recurso compartido tiene al menos 100 GiB, en una cuenta de almacenamiento que el driver crea en el grupo de recursos de nodos, accesible solo desde la red virtual del clúster |

Los dos scripts de creación prueban las clases antes de terminar: dos pods comparten un volumen RWX (y uno RWO en AKS).

## Desde tu propia máquina

Los scripts que ejecuta la página están en [`server/azure`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/azure)
(la página también los ofrece en un zip). Necesitan el Azure CLI, ssh y ssh-keygen (VM), kubectl y helm (AKS), curl y
python3:

```bash
cd server/azure
az login
NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-poc ./vm-create.sh      # o aks-create.sh
NAME=dx-compose-poc RESOURCE_GROUP=rg-dx-poc ./vm-destroy.sh     # borra todo lo etiquetado dx-installer=NAME
```

| Variable | Por defecto | |
|---|---|---|
| `NAME` | `dx-compose-poc` | 3-32 letras minúsculas, dígitos y guiones; el valor de la etiqueta y el prefijo de cada recurso |
| `RESOURCE_GROUP` | (obligatoria) | El grupo de recursos, que debe existir |
| `LOCATION` | la ubicación del grupo de recursos | |
| `VM_SIZE` / `NODE_TYPE` | `Standard_D16s_v7` / `Standard_D8s_v7` | |
| `DISK_GB` (VM), `NODES`, `NODE_DISK_GB` (AKS) | `200`, `2`, `128` | |
| `ALLOWED_CIDR` | — | CIDR separados por comas que pueden llegar al SSH y a la API de Kubernetes (siempre se añade la IP de la máquina que ejecuta el script) |
| `K8S_VERSION` (AKS) | la de AKS por defecto | |
| `NODE_RESOURCE_GROUP` (AKS) | `<grupo-de-recursos>-<nombre>-nodes` | |
| `OUT` | `./azure-<nombre>` | Dónde se escriben el kubeconfig, la clave SSH y README.txt |

`aks-create.sh` se puede volver a ejecutar sobre un clúster que creó él (etiqueta `dx-installer=NAME`) cuya
preparación se quedó a medias: se salta la creación y termina el resto.

## Borrarlo

Desde la página (*Borrar todo ahora*, o *¿Creaste un entorno antes y quieres borrarlo?*) o con `vm-destroy.sh` /
`aks-destroy.sh`. El borrado de la VM elimina la VM, su disco, la interfaz de red, la IP pública, el grupo de seguridad
de red y la red virtual, y comprueba que no queda nada etiquetado `dx-installer=<nombre>`. El de AKS borra el clúster
(AKS borra con él su grupo de recursos de nodos y todo lo que contiene: nodos, discos, recursos compartidos,
balanceador, IP públicas) y espera a que ese grupo desaparezca. El grupo de recursos que indicaste nunca se borra.

## Probado

West Europe, noviembre de 2026, con el Azure CLI 2.93.0: la VM (k3s 1.35, prueba RWX de Longhorn, kubeconfig desde
fuera, ~5,5 min) y AKS 1.36 (2 × Standard_D8s_v7, volúmenes Azure Disk y Azure Files NFS, IP pública del balanceador,
~7 min), creados y borrados con sus scripts y desde la página, sin dejar nada en el grupo de recursos. La etapa 0 de una
carpeta generada (detección de Traefik, comprobación del clúster y de las StorageClasses, namespaces, OpenLDAP en un
volumen persistente) se ejecutó en los dos. Borrar la VM tarda menos de un minuto; borrar AKS tardó entre 6 y 27
minutos (el tiempo propio de Azure). Las evidencias
están en el pull request de [#62](https://github.com/europesip/hcl-dx-compose-installer/issues/62).
