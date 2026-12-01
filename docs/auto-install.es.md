# Instalación automática de DX tras crear un entorno en la nube

[English](auto-install.md) · **Español**

Cuando la página te crea el entorno (AWS, Azure, OVHcloud o Google Cloud), también puede instalar DX en él a
continuación y enseñarte cada paso mientras se ejecuta. Es **opcional y está desactivado por defecto** (#96).

## Seguimos recomendando dos pasos

Funciona, pero dos pasos separados (crear el entorno y luego instalar DX) se siguen mejor:

- compruebas antes el clúster nuevo (nodos, StorageClasses, la prueba RWX) sin DX encima;
- creas el registro DNS con calma e instalas DX **desde el principio con tu nombre de host definitivo y su certificado**;
- si algo falla, sabes en qué fase.

## Cómo funciona

1. En la pantalla de la nube, marca **Instalar DX automáticamente cuando el entorno esté listo** y elige el nombre de
   host (abajo). Crea el entorno.
2. **No hace falta esperar**: pulsa *Siguiente* y contesta el resto del asistente (despliegue, detalles) mientras se
   crea el entorno.
3. En el último paso (*Descarga*) la instalación empieza sola. El servidor del instalador:
   - espera al entorno (su kubeconfig y su IP pública);
   - con un nombre propio, espera a que el nombre resuelva al entorno (o crea el registro en Route 53);
   - ejecuta `install.sh --yes` de la carpeta que generó la página contra el clúster nuevo;
   - opcionalmente, obtiene un certificado de Let's Encrypt para tu nombre.
4. La página muestra las fases (*Entorno · DNS · Instalar DX · Certificado · Listo*) y cada paso de `install.sh` con
   su estado y su tiempo, y el log. Al final, el enlace del portal.

La tarea se ejecuta en el servidor del instalador: cerrar el navegador no la para, y al volver a abrir la página se
ve otra vez. Puedes seguir descargando la carpeta (`dx-compose-install.zip`) como siempre.

## El nombre de host

| Opción | Qué pasa |
|---|---|
| **Nombre automático (nip.io)** | `dx-demo.<IP>.nip.io`, que se rellena en cuanto el entorno tiene su IP. No hay que configurar nada. Para pruebas y demos, no para producción. |
| **Mi propio nombre** · *Creo yo el registro DNS* | En cuanto el entorno tiene su IP pública (con una VM, unos minutos antes de estar listo), la página muestra el registro que hay que crear (`A <nombre> → <IP>`, o un `CNAME` al balanceador en EKS). Antes de instalar DX, el instalador comprueba con resolvedores públicos (1.1.1.1, 8.8.8.8) que el nombre resuelve a ella, cada 10 s durante hasta 30 min; después se pausa con **Continuar** / **Cancelar** en vez de fallar. También puedes saltarte la comprobación. |
| **Mi propio nombre** · *Crearlo en Amazon Route 53* | El instalador crea (o actualiza) el registro en la zona pública de tu cuenta de AWS que contiene el nombre, en cuanto se conoce la IP, así se propaga mientras se monta el clúster. Vale para cualquier nube: solo hace falta que el dominio esté en Route 53. Las claves necesitan `route53:ListHostedZones`, `ListResourceRecordSets` y `ChangeResourceRecordSets`; se quedan en la memoria de la página (o el servidor usa sus propias credenciales, abajo). |
| **Let's Encrypt** (solo con nombre propio) | cert-manager (se instala si el clúster no lo tiene), un ClusterIssuer con el reto HTTP-01 a través del controlador de Ingress y un Certificate para el nombre (Secret `dx-tls-public`). La ruta de DX pasa a usarlo cuando está Ready; hasta entonces DX mantiene su certificado autofirmado, así que un fallo aquí nunca rompe el portal. El puerto 80 tiene que llegar al clúster. |

En Kubernetes gestionado (EKS, AKS, GKE, MKS) la IP pública es el balanceador del clúster, que se conoce cerca del
final de su creación. ROSA usa siempre el nombre automático del router de OpenShift.

## Cuando falla un paso

El paso que falla se marca en rojo con el error. **Reintentar desde <paso>** vuelve a ejecutar
`install.sh --from <paso>` con la misma carpeta, después de corregir la causa. La carpeta de una instalación fallida
tiene tus respuestas (contraseñas, el token de HCL), así que se queda en el servidor solo para el reintento:
**Descartar su carpeta** la borra, igual que una instalación que termina bien y que parar el servidor. Los valores que
la página marca como secretos se enmascaran en el log.

## Borrar un entorno días después

Las pantallas de la nube ya podían borrar un entorno por su nombre (*¿Creaste un entorno antes y quieres borrarlo?*).
Ahora esa tarjeta tiene además:

- **Buscar mis entornos**: una lista de solo lectura de lo que lleva la etiqueta (o el nombre) `dx-installer` en la
  cuenta, el proyecto o el grupo de recursos, cada uno con su botón **Borrar**.
- Los entornos **creados desde esta app** (guardados en este navegador o en la app de escritorio), marcados como tales.
- Si el instalador creó el registro DNS en Route 53, al borrar el entorno se borra también ese registro. Si ya no
  tienes a mano las credenciales de AWS, el registro aparece con un botón **Borrar el registro DNS**.

## Ajustes del servidor

| Variable | Por defecto | Significado |
|---|---|---|
| `ROUTE53_SERVER_CREDENTIALS` | `false` | `true`: los registros de Route 53 usan las credenciales de AWS de la máquina (o el pod) que ejecuta el servidor (su entorno o su perfil), en vez de claves escritas en la página. Cualquiera que pueda abrir la página podría usarlas. |
| `DNS_WAIT_MINUTES` | `30` | Cuánto espera la instalación al DNS antes de pausarse. |

El servidor necesita las mismas herramientas que `install.sh` (`kubectl`, `helm`, `openssl`, `curl`): la imagen de
contenedor y la app de escritorio ya las tienen.

## API (para automatizar)

- `POST /api/installs` `{env, host, hostMode: auto|own, zip (base64 de la carpeta), steps, mask, dns: manual|route53, creds, letsencrypt, acmeEmail}`
- `GET /api/installs/<id>` y `/events` (server-sent events: `state`, `line`, `end`)
- `POST /api/installs/<id>/continue | cancel | retry {from} | discard`
- `POST /api/jobs {kind, action: "list", params, creds}`: los entornos encontrados (`envs`)
- `POST /api/dns/delete {record, creds}`
