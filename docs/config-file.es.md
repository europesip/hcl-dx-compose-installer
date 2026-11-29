# Exportar e importar la configuración

[English](config-file.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

La página solo recuerda tus respuestas en tu navegador. Para llevarlas a otro PC o navegador, compartirlas con un
compañero o reutilizarlas en automatización, usa el botón **Configuración** de la parte superior de la página:

- **Valores por defecto** y **Nube** guardan los valores que usas siempre, para que las pantallas empiecen ya rellenas
  (ver [Valores por defecto](#valores-por-defecto)).
- **Exportar** guarda `dx-installer-config.json`.
- **Importar** lo vuelve a abrir: suéltalo sobre el diálogo o elígelo. Antes de aplicar nada, ves qué cambia.

## Valores por defecto

La pestaña **Valores por defecto** guarda los valores que se piden en el paso 4 (*Datos*): el usuario y el CLI secret
del registro de HCL (o tu propio repositorio de imágenes, su usuario y contraseña), el nombre de host de DX, la
contraseña de wpsadmin y los usuarios de demo, el proveedor de IA y su clave, y SOPS (claves públicas de age). La
pestaña **Nube** guarda los ajustes y credenciales de las pantallas de entorno: AWS (región, nombre, claves de acceso),
Azure (grupo de recursos, nombre, tenant, cliente, secreto, suscripción), OVHcloud (proyecto, región, nombre, endpoint
y claves) y Google Cloud (proyecto, región, nombre y la clave de la cuenta de servicio). Cada campo tiene las mismas
comprobaciones que en su pantalla; déjalo vacío para no tener valor por defecto.

- Cuando llegas al paso 4 o a una pantalla de la nube, empieza con tus valores por defecto. Un valor por defecto solo
  rellena lo que aún tiene su valor de fábrica: **lo que escribiste nunca se sustituye**.
- Cuando una pantalla tiene valores distintos de tus valores por defecto, ofrece **Guardar como valor por defecto**.
  Nada cambia tus valores por defecto sin ese clic.
- Las claves son las de las respuestas del [modo headless](headless.es.md#respuestas) y las de los ajustes de la nube de abajo:
  los valores por defecto son respuestas.

![El diálogo Configuración: los valores por defecto del paso 4](images/config-defaults.png)

Dónde se guardan:

| | Valores que no son secretos | Secretos (CLI secret, contraseñas, claves de IA, credenciales de la nube) |
|---|---|---|
| Aplicación de escritorio | El almacenamiento de la aplicación en este PC | **Administrador de credenciales de Windows** de tu usuario (*Panel de control › Administrador de credenciales › Credenciales de Windows*, `dx-installer-wizard:defaults…`), nunca en un fichero |
| Página web (contenedor, chart de Helm) | Este navegador (localStorage) | **Solo esta pestaña**, hasta que la cierres (sessionStorage), salvo que marques **Recordar los secretos en este dispositivo**: entonces en este navegador, en texto plano, con un aviso. Solo en tu propio ordenador |

**Borrar todo** elimina todos los valores por defecto (en la aplicación de escritorio, también del Administrador de
credenciales).

La exportación de abajo lleva los valores por defecto: los que no son secretos en claro (`defaults`), sus secretos solo
dentro de `encryptedSecrets`. Al importar el fichero se añaden a tus valores por defecto y rellenan las pantallas.

## Un fichero para la página y la línea de comandos

El fichero usa **el formato de respuestas del [modo headless](headless.es.md#respuestas)** (`schemaVersion` 1, las mismas claves
que `dx-installer schema`). Por eso el mismo fichero sirve en tres sitios:

- en la página, con **Importar**;
- con la línea de comandos del modo headless, solo para automatización sin la página (CI, scripts): ver
  [Línea de comandos](headless.es.md#línea-de-comandos). En el asistente solo necesitas **Descargar
  dx-installer-config.json** e **Importar**;
- en automatización que use la librería headless, por ejemplo una plantilla de Backstage.

```json
{
  "schemaVersion": 1,
  "exported": {"by": "DX Installer Wizard 2.16.0", "at": "2026-11-29T10:00:00.000Z"},
  "envSource": "aws", "awsKind": "eks", "preset": "all", "DX_HOST": "dx.example.com", "HCL_HARBOR_USER": "tu@example.com",
  "cloud": {"aws": {"region": "eu-central-1", "name": "dx-poc-1"}}
}
```

- Solo se escriben las respuestas distintas de su valor por defecto. Al importar, una respuesta que no está en el
  fichero toma su valor por defecto, como en la línea de comandos.
- `exported` (qué instalador escribió el fichero y cuándo), `cloud` y `encryptedSecrets` no son respuestas.
  `dx-installer generate` los ignora.
- `cloud` guarda los ajustes de las pantallas de la nube, nunca sus credenciales:
  - AWS: región y nombre;
  - Azure: grupo de recursos y nombre;
  - OVHcloud: id del proyecto, región y nombre;
  - Google Cloud: id del proyecto, región y nombre.
- Si aún no se eligió un despliegue, el fichero no tiene `preset`. La página lo importa, pero la línea de comandos
  pide uno.

## Sin secretos por defecto

El fichero **no tiene ningún secreto** salvo que los pidas. Quedan fuera el secreto CLI del registro de HCL, las claves
de los proveedores de IA, las contraseñas, la clave privada TLS y las credenciales de la nube, así que el fichero se
puede compartir y subir a Git.

## Secretos, cifrados con una frase de paso

Marca **Incluir los secretos, cifrados con una frase de paso** y escribe dos veces una frase de paso (al menos 10
caracteres). Los secretos van en `encryptedSecrets`, **nunca en texto plano**:

- registro de HCL, claves de los proveedores de IA, contraseñas, Oracle, la clave privada TLS;
- las credenciales de la nube escritas en esta sesión (AWS, Azure, OVHcloud, Google Cloud). Solo se guardan en memoria, nunca en
  el almacenamiento del navegador.

| | |
|---|---|
| Derivación de la clave | PBKDF2 con SHA-256, **600 000 iteraciones**, sal aleatoria de 16 bytes |
| Cifrado | AES-256-GCM, IV aleatorio de 12 bytes, autenticado (un fichero modificado se rechaza) |
| Dónde | En tu navegador, con WebCrypto: no se envía nada a ningún servidor |
| Formato | `encryptedSecrets.formatVersion` 1, con el algoritmo, las iteraciones, la sal y el IV en el fichero |

Guarda la frase de paso: sin ella, los secretos no se pueden recuperar. Compártela por otro canal, nunca junto al
fichero.

> WebCrypto solo funciona en una página segura: **HTTPS o `localhost`**. Si el instalador se abre por HTTP sin cifrar
> en otra dirección, la página puede exportar sin secretos, y puede importar un fichero sin sus secretos.

La línea de comandos no descifra `encryptedSecrets`: los deja fuera con un aviso, como con cualquier fichero de
respuestas sin secretos (ver [Secretos](headless.es.md#secretos)). Para usar los secretos, importa el fichero en la
página.

## Importar

1. Suelta el fichero sobre el diálogo, o elígelo.
2. Se comprueba con el esquema de respuestas. Se listan los errores (clave desconocida, valor incorrecto,
   `schemaVersion` más nuevo) y no se aplica nada.
3. Si el fichero tiene secretos, la página pide la frase de paso. Una frase incorrecta da un error claro. También
   puedes importar el fichero **sin los secretos**.
4. Ves cada cambio (`clave: antes → después`). Los secretos solo se muestran como `••••`.
5. **Aplicar.** Los secretos que escribiste en esta sesión se mantienen, salvo que el fichero traiga otros.

Los ajustes de la nube van a las pantallas de la nube. Las credenciales importadas rellenan el formulario de la
pantalla de la nube la próxima vez que la abras. Los valores por defecto del fichero (`defaults.…` en la lista de
cambios) se añaden a tus valores por defecto.
