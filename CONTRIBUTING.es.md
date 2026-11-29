<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Cómo contribuir a DX Installer Wizard, by EUROPESIP

[English](CONTRIBUTING.md) · **Español**

Gracias por ayudar. Los avisos de errores, las ideas, las correcciones de la documentación y los pull requests son
bienvenidos. Esta página explica cómo preparar el proyecto, cómo pasa un cambio de una issue a un pull request
integrado y las pocas reglas que debe cumplir toda contribución. Todas las personas que participan siguen el
[Código de conducta](CODE_OF_CONDUCT.md).

> **Los problemas de seguridad no se comunican en issues públicas.** Consulta [SECURITY.md](SECURITY.md).

## Preparación

| Necesitas | Para |
|---|---|
| **Node.js 22 o posterior** (la CI usa la 24) y npm | la página, el servidor, las pruebas unitarias y la compilación |
| **Go** (la versión de `desktop/go.mod`) | solo la aplicación de escritorio (`desktop/`) |
| **Playwright Chromium** (`npx playwright install --with-deps chromium`) | el golden test y las pruebas de extremo a extremo de la interfaz y del escritorio |
| Docker o Podman, Helm | opcional: la imagen de contenedor y el chart |

```bash
git clone https://github.com/europesip/hcl-dx-compose-installer.git
cd hcl-dx-compose-installer
npm ci
npm run dev        # página con recarga en caliente (Vite)
npm run preview    # compilación + el servidor real en http://localhost:8080
```

## Probar y compilar

Lo que ejecuta la CI (`.github/workflows/build.yml`) en cada pull request:

```bash
npm test           # pruebas unitarias (node --test test/*.test.mjs)
npm run build      # compilación de producción en dist/
```

- **Golden test.** El motor de generación (`src/engine/`) debe seguir generando los mismos ficheros que el asistente
  congelado de [HCL DX Compose Labs](https://github.com/europesip/hcl-dx-compose-labs):
  `WIZARD=<ruta a hcl-dx-compose-labs>/docs/index.html node test/golden.e2e.mjs`
- **Prueba de extremo a extremo de la interfaz**, contra un servidor en marcha:
  `node test/ui.e2e.mjs http://localhost:8080/ /tmp/e2e`
- **Versión.** En una versión nueva, `version` de `package.json` debe coincidir con `appVersion` de
  `chart/hcl-dx-compose-installer/Chart.yaml`; `helm lint chart/hcl-dx-compose-installer` debe pasar.
- **Aplicación de escritorio** (`desktop/`):

  ```bash
  cd desktop
  scripts/prepare.sh                 # incrusta la página y el paquete del servidor
  go vet ./... && GOOS=windows go vet ./... && go test ./...
  scripts/build.sh                   # .exe de Windows y binario Linux en modo navegador en desktop/dist/
  ```

  El binario en modo navegador se prueba con `test/desktop.e2e.mjs` (consulta el job `desktop` del workflow y
  [docs/desktop.es.md](docs/desktop.es.md)).

`dist/` y `package-lock.json` se generan: no los edites nunca a mano.

## De la issue al pull request

El proceso completo está en [docs/workflow.es.md](docs/workflow.es.md). En resumen:

1. **Abre primero una issue** con uno de los formularios (mejora como especificación corta, error, deuda técnica).
   Las issues en blanco están desactivadas. Las preguntas van a las [preguntas frecuentes](docs/faq.es.md); los
   problemas del propio DX Compose van al soporte de HCL.
2. Para cambios con un esfuerzo de 5 o más, escribe la especificación en `docs/specs/<issue>-<nombre-corto>.md` a
   partir de [docs/specs/TEMPLATE.md](docs/specs/TEMPLATE.md).
3. Haz un **fork** del repositorio (contribuyentes externos) y crea una rama `<issue>-<nombre-corto>`, por ejemplo
   `42-oracle-ssl`.
4. Abre un pull request que diga `Closes #<issue>` y rellena la plantilla: criterios de aceptación, cómo se ha
   probado, lista de comprobación de la versión.
5. Una persona responsable del proyecto lo revisa. La CI debe estar en verde antes de integrarlo. Las versiones
   (número, etiqueta, imagen, chart, aplicación de escritorio) las preparan los responsables: un pull request no
   cambia la versión salvo que sea el de la versión.

## Reglas para todo cambio

- **Documentación en inglés y en español:** `*.md` y `*.es.md`, README, CHANGELOG y las páginas nuevas en la
  navegación de `mkdocs.yml` (la documentación también se publica como TechDocs).
- **Commits:** asunto corto en inglés, en imperativo, que diga qué cambia y por qué, con el número de issue si lo
  hay (`(#42)`). El sign-off (`git commit -s`) es bienvenido pero no obligatorio.
- **Cabecera SPDX en cada fichero fuente nuevo**, con la sintaxis de comentario del lenguaje:
  `SPDX-License-Identifier: AGPL-3.0-only` y `Copyright (c) 2026 EUROPESIP`.
- **No subas nunca secretos:** contraseñas, tokens, kubeconfigs, claves, datos de licencia de productos de HCL, el SQL
  de preparación de PostgreSQL de DX ni nombres de máquinas internas. Usa `example.com` en la documentación y los
  ejemplos.
- **Nombres de producto:** este proyecto es **"DX Installer Wizard, by EUROPESIP"**. No pongas nunca "HCL" en el
  nombre de este proyecto, de un fork presentado como nuestro ni de ninguna de sus partes, y mantén el aviso "no es un
  producto de HCL". Nombra los productos de HCL por su propio nombre (HCL DX Compose, HCL Digital Experience).
- **Las carpetas generadas deben funcionar en clústeres más nuevos** y el motor debe mantener el golden test en
  verde: los detalles están en [AGENTS.md](AGENTS.md), también si trabajas con herramientas de IA.

## Licencia de las contribuciones

DX Installer Wizard tiene licencia **GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`,
[LICENSE](LICENSE)), con el permiso adicional de la sección 7 en [NOTICE](NOTICE): los ficheros que genera el
asistente son de quien los genera.

Al abrir un pull request aceptas que tu contribución se publique con las mismas condiciones (`AGPL-3.0-only` con el
permiso de NOTICE) y confirmas que tienes derecho a aportarla. Mantén el aviso de copyright, el texto de la licencia,
el fichero NOTICE y la atribución "by EUROPESIP" en cualquier copia o reelaboración del código.

## Marcas

HCL, HCL Digital Experience y HCL DX Compose son marcas de HCL Technologies. Este proyecto no es un producto de HCL
ni está respaldado por HCL. EUROPESIP y su logotipo son marcas de EUROPESIP. Los demás nombres de producto son
marcas de sus respectivos propietarios.

## Contacto

**EUROPESIP** · https://www.europesip.com · info@europesip.com
