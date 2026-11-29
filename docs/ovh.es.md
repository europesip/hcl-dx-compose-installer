# Entornos en OVHcloud

[English](ovh.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

El instalador puede crear el entorno de Kubernetes para HCL DX Compose en **OVHcloud Public Cloud**, junto a AWS y
Azure: una instancia de Public Cloud con k3s (el equivalente de EC2 y de la VM de Azure) o un clúster de **OVHcloud
Managed Kubernetes Service (MKS)** (el equivalente de EKS y AKS). En la página: *No tengo Kubernetes* › *En la nube:
OVHcloud*.

![Opciones de OVHcloud con estimación de precio](images/ovh.es.jpg)

## Por qué OVHcloud: soberanía europea

**🇪🇺 Nube soberana europea.** OVHcloud es una empresa europea, con sede en Francia. Las regiones que ofrece la página
son centros de datos en la UE, operados por OVHcloud bajo el derecho de la UE. OVHcloud no tiene una matriz
estadounidense: la CLOUD Act de Estados Unidos, que se aplica a los proveedores bajo jurisdicción estadounidense, no se
aplica a sus servicios europeos (sus regiones de Estados Unidos las gestiona una filial separada, OVHcloud US, y el
instalador no las ofrece). Para una prueba de concepto cuyos datos deben quedarse bajo jurisdicción europea, es la
opción que mantiene en Europa tanto las máquinas como el proveedor. El instalador no afirma ninguna certificación:
revisa las ofertas y los contratos de OVHcloud que necesite tu organización.

## Qué crea cada opción

| Script | Qué crea | Precio aprox. (EUR, sin IVA) |
|---|---|---|
| `instance-create.sh` | una instancia b3-64 (16 vCPU, 64 GB, disco NVMe de 400 GB, IPv4 pública, Ubuntu 24.04) con k3s, Helm, Longhorn y las StorageClasses `dx-deploy-rwo` / `dx-deploy-rwx`, Traefik; una clave SSH y un grupo de seguridad; DX en `dx-demo.<IP>.nip.io` | ~0,41 EUR/hora · ~9,8 EUR/día · ~299 EUR/mes |
| `mks-create.sh` | MKS (plan gratuito) con 2 nodos b3-32, Cinder CSI (`dx-deploy-rwo`), un servidor NFS sobre un volumen Cinder de 200 GB (`dx-deploy-rwx`), Traefik detrás de un Public Cloud Load Balancer, una red privada con gateway, un kubeconfig propio | ~0,45 EUR/hora · ~10,9 EUR/día · ~331 EUR/mes |

Cuestan dinero mientras existen: bórralos al terminar. Un mes son 24×7; la página muestra el coste por hora, por día y
por mes del modelo elegido. Los precios son los precios por hora del catálogo público de OVHcloud (noviembre de 2026,
sin IVA); la transferencia de datos está incluida por OVHcloud en las regiones europeas. El importe real lo fija
OVHcloud.

**Modelos y regiones.** Los valores por defecto (16 vCPU y 64 GB en total) dejan sitio para la instalación más grande
que puede generar el instalador, con todas las etapas y extras; la página avisa si se elige un modelo menor. La región
por defecto es **DE1** (Fráncfort); la página ofrece las regiones europeas activadas en tu proyecto (GRA9, GRA11,
SBG5, WAW1, EU-WEST-PAR, EU-SOUTH-MIL), y para MKS solo las que tienen MKS. Un proyecto nuevo tiene cuotas pequeñas: revisa
*Public Cloud › Quota and regions* en el panel de control (16 vCPU y 64 GB de RAM para los valores por defecto).

## Un proyecto, nombres en lugar de etiquetas

Todo va en **un proyecto de Public Cloud** (su id, de 32 caracteres, está bajo el nombre del proyecto en el panel de
control). OVHcloud no tiene grupos de recursos ni etiquetas en la mayoría de los recursos, así que cada recurso que
crean los scripts **se llama `dx-installer-<nombre>`**: la instancia, la clave SSH, el grupo de seguridad, la red
privada, su subred y su gateway, el clúster MKS y su grupo de nodos (así los nodos se llaman
`dx-installer-<nombre>-node-…`). Lo que crea el propio clúster MKS lleva el id del clúster (la primera parte del nombre
de host de su API, p. ej. `abc123` en `abc123.c1.de1.k8s.ovh.net`): el balanceador de Traefik
(`kube_service_<id>_traefik_traefik`) y los volúmenes Cinder (`ovh-managed-kubernetes-<id>-pvc-…`). Los scripts de
borrado eliminan **solo lo que lleva exactamente esos nombres**: nada más del proyecto se toca nunca, así que se puede usar un proyecto
que ya tenga otras máquinas.

## Acceso a la API

Los scripts hablan con la API de OVHcloud con una **aplicación de la API** y una **consumer key**. Créalas en
[api.ovh.com/createToken](https://eu.api.ovh.com/createToken/) (Europa) limitadas a tu proyecto:

```
GET    /cloud/project/<id del proyecto>/*
POST   /cloud/project/<id del proyecto>/*
PUT    /cloud/project/<id del proyecto>/*
DELETE /cloud/project/<id del proyecto>/*
```

y con una validez corta (por ejemplo un día). Eso da la application key, el application secret y la consumer key.

| Forma | Dónde | Cómo |
|---|---|---|
| **Claves de la API** (recomendado) | la página, o las variables `OVH_APPLICATION_KEY`, `OVH_APPLICATION_SECRET`, `OVH_CONSUMER_KEY` (+ `OVH_ENDPOINT`: `ovh-eu`, `ovh-ca`, `ovh-us`) | En la página van solo al servidor del propio instalador, para la operación que pidas, en el entorno de ese proceso; se enmascaran en el log (el id del proyecto también) y nunca se guardan |
| **Tu `~/.ovh.conf`** | los scripts en tu propia máquina | El fichero del cliente oficial `python-ovh`: `[default] endpoint=ovh-eu` y `[ovh-eu]` con `application_key`, `application_secret`, `consumer_key` (o `OVH_CONF` con su ruta) |
| **El `ovh.conf` del propio instalador** | la página, solo si su administrador lo permite | Arranca el servidor con `OVH_CONF_LOGIN=true` y el fichero en `~/.ovh.conf` (o `OVH_CONF`). Desactivado por defecto: cualquiera que abra la página podría usar esas claves |

El botón *Comprobar* de la página muestra el proyecto y las regiones que admiten la opción elegida antes de crear nada.

**Grupos de seguridad.** La API de OVHcloud no tiene grupos de seguridad. Para restringir la instancia,
`instance-create.sh` e `instance-destroy.sh` crean un **usuario temporal de OpenStack** del proyecto (descripción
`dx-installer-<nombre>`, roles `network_operator` y `network_security_operator`), usan su token con la API de red de
OpenStack y **lo borran al terminar el script**, también tras un error o una cancelación. Por eso la consumer key
necesita `POST` y `DELETE` sobre `/cloud/project/<id>/*` (los usuarios están en `/cloud/project/<id>/user`).

## Red y acceso

- **Instancia:** el grupo de seguridad permite SSH (22) y la API de Kubernetes (6443) **solo desde las IPs que indiques**
  (tu IP pública viene rellena) **y la IP pública del propio instalador**, que la necesita para el SSH; los puertos 80
  y 443 (DX) y el ping quedan abiertos a todos. Sustituye al grupo de seguridad por defecto (que lo deja pasar todo) en
  el puerto público de la instancia nada más arrancar. La instancia está en la red pública (Ext-Net) con su propia IPv4.
- **MKS:** la API de Kubernetes solo acepta las mismas IPs (las restricciones de IP del API server de MKS); el
  balanceador de Traefik (80, 443) es público. Los nodos están en una red privada `dx-installer-<nombre>`
  (`10.100.0.0/24`, `NET_CIDR`, en una VLAN libre del vRack del proyecto) con un gateway de tamaño S: el balanceador lo
  necesita para su IP flotante pública. Las redes privadas necesitan un vRack (panel de control › Public Cloud ›
  Private network).
- El kubeconfig funciona desde fuera: el certificado de k3s incluye la IP pública de la instancia; en MKS contiene las
  credenciales de administrador del clúster (un certificado de cliente), así que guárdalo bien y borra el clúster al
  terminar.

## Almacenamiento

| | Instancia (k3s) | MKS |
|---|---|---|
| `dx-deploy-rwo` | Longhorn, una réplica, en el disco NVMe de 400 GB | Cinder (`cinder.csi.openstack.org`, high-speed, `WaitForFirstConsumer`) |
| `dx-deploy-rwx` | Longhorn RWX (NFS dentro del nodo) | Un servidor NFS dentro del clúster ([nfs-ganesha server provisioner](https://github.com/kubernetes-sigs/nfs-ganesha-server-and-external-provisioner) 1.8.0, NFSv4.1) cuyos datos están en un volumen Cinder de 200 GB (`NFS_GB`); cada volumen RWX es una carpeta suya |

OVHcloud File Storage (NFS gestionado) necesita una red del vRack y un driver CSI propio; el servidor NFS dentro del
clúster es más sencillo y funciona en cualquier clúster MKS. Un servidor NFS nuevo mantiene un periodo de gracia de unos 90
segundos tras arrancar, en el que las primeras escrituras esperan; el script de creación lo espera en su prueba. El
servidor NFS es un único pod: si su nodo cae, los volúmenes RWX esperan a que vuelva (válido para una prueba de
concepto, no para producción). Los dos scripts de creación prueban las clases antes de
terminar: dos pods comparten un volumen RWX (y uno RWO en MKS).

## Desde tu propia máquina

Los scripts que ejecuta la página están en [`server/ovh`](https://github.com/europesip/hcl-dx-compose-installer/tree/main/server/ovh)
(la página también los ofrece en un zip). Necesitan python3 (el cliente de la API `ovh.py` solo usa su biblioteca
estándar: sin SDK ni CLI de OpenStack), curl, ssh y ssh-keygen (instancia), kubectl y helm (MKS):

```bash
cd server/ovh
NAME=dx-compose-poc OVH_PROJECT_ID=<id del proyecto> REGION=DE1 ./instance-create.sh    # o mks-create.sh
NAME=dx-compose-poc OVH_PROJECT_ID=<id del proyecto> REGION=DE1 ./instance-destroy.sh   # borra todo lo que se llama dx-installer-NAME
```

| Variable | Por defecto | |
|---|---|---|
| `NAME` | `dx-compose-poc` | De 3 a 32 minúsculas, dígitos y guiones; cada recurso se llama `dx-installer-<NAME>` |
| `OVH_PROJECT_ID` | (obligatoria) | El proyecto de Public Cloud |
| `REGION` | `DE1` | |
| `FLAVOR` | `b3-64` (instancia) / `b3-32` (nodos de MKS) | |
| `NODES`, `K8S_VERSION`, `NFS_GB`, `NET_CIDR` (MKS) | `2`, `1.35`, `200`, `10.100.0.0/24` | |
| `ALLOWED_CIDR` | — | CIDRs separados por comas que pueden llegar al SSH y a la API de Kubernetes (la IP de la máquina que ejecuta el script se añade siempre) |
| `OUT` | `./ovh-<nombre>` | Dónde se escriben el kubeconfig, la clave SSH y README.txt |

`mks-create.sh` se puede volver a ejecutar sobre un clúster que creó y cuya preparación se quedó a medias: se salta la
creación y termina el resto.

## Borrarlo

Desde la página (*Borrar todo ahora*, o *¿Creaste un entorno antes y quieres borrarlo?*) o con `instance-destroy.sh` /
`mks-destroy.sh`. El borrado de la instancia elimina la instancia (su disco va con ella), el grupo de seguridad y la
clave SSH, y comprueba que no queda nada llamado `dx-installer-<nombre>`. El borrado de MKS elimina primero, dentro del
clúster, los Services de tipo LoadBalancer, los namespaces de las cargas de trabajo y todos los persistent volume
claims (así el cloud controller y Cinder borran el balanceador, su IP flotante y los volúmenes), después el clúster
(con su grupo de nodos y sus nodos), cualquier balanceador o volumen de ese clúster que quede (por el id del clúster),
el gateway y la red privada, y vuelve a comprobar. Si se interrumpe cuando el clúster ya no existe, vuelve a
ejecutarlo con la misma carpeta `OUT`: guarda el id del clúster en `OUT/.cluster-id` para eso.

## Probado

DE1 (Fráncfort), noviembre de 2026: la instancia (b3-64, k3s 1.35, prueba RWX de Longhorn, kubeconfig desde fuera,
~6 min) y MKS 1.35 (2 × b3-32, volúmenes Cinder y NFS, IP pública del balanceador, ~11 min), creados y borrados
con sus scripts y desde la página; después, el listado de la API del proyecto no mostraba nada llamado
`dx-installer-*` (instancias, volúmenes, clústeres, redes privadas, gateways, balanceadores, grupos de seguridad,
usuarios, claves SSH). La etapa 0 de una carpeta generada (detección de Traefik, comprobación del clúster y de las
StorageClasses, namespaces, OpenLDAP en un volumen persistente) funcionó en los dos. Borrar la instancia lleva un
minuto, MKS unos 4 minutos. La evidencia está en el pull request de
[#64](https://github.com/europesip/hcl-dx-compose-installer/issues/64).
