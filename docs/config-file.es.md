# Exportar e importar la configuración

[English](config-file.md) · **Español** · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

La página solo recuerda tus respuestas en tu navegador. Para llevarlas a otro PC o navegador, compartirlas con un
compañero o reutilizarlas en automatización, usa el botón **Configuración** de la parte superior de la página:

- **Exportar** guarda `dx-installer-config.json`.
- **Importar** lo vuelve a abrir: suéltalo sobre el diálogo o elígelo. Antes de aplicar nada, ves qué cambia.

## Un fichero para la página y la línea de comandos

El fichero usa **el formato de respuestas del [modo headless](headless.es.md)** (`schemaVersion` 1, las mismas claves
que `dx-installer schema`). Por eso el mismo fichero sirve en tres sitios:

- en la página, con **Importar**;
- con la línea de comandos: `npx dx-installer generate --answers dx-installer-config.json --out dx-install`;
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
pantalla de la nube la próxima vez que la abras.
