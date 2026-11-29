# DX Installer Wizard · Preguntas frecuentes

[English](faq.md) · **Español** · [Errores frecuentes](troubleshooting.es.md) · [README](https://github.com/europesip/hcl-dx-compose-installer/blob/main/README.es.md)

**¿Qué es?**
Un instalador web guiado para **HCL DX Compose**, de EUROPESIP. Te ayuda a preparar un entorno Kubernetes, elegir qué
instalar y descargar una instalación lista para ejecutar (scripts rellenos con tus valores y un RUNBOOK).

**¿Sirve para producción?**
No. Está pensado para **pruebas de concepto, desarrollo y entornos de pruebas**. Para producción hacen falta ajuste y
dimensionamiento; EUROPESIP y los partners de HCL lo ofrecen como servicio.

**¿Es de código abierto?**
Sí, con [licencia GNU AGPL-3.0](https://github.com/europesip/hcl-dx-compose-installer/blob/main/LICENSE). HCL DX Compose es un producto de HCL: necesitas tu propia cuenta de
HCL para descargar sus imágenes y charts de hclcr.io.

**¿Qué necesito?**
Una cuenta de HCL con acceso a hclcr.io, un clúster Kubernetes (o unos minutos para crear uno) y, para el asistente de
IA, una clave de API de OpenRouter. Para ejecutar el propio instalador: Docker, o un clúster Kubernetes.

**¿Cómo vuelvo al principio? ¿Pierdo mis respuestas?**
El **Inicio** está en todas las pantallas (el botón y el logotipo de la cabecera, la ruta encima de la pantalla y
*Ver › Inicio* en la aplicación de escritorio). Tus respuestas se conservan: el Inicio muestra la tarjeta *Proceso sin
terminar* para continuarlo, y al abrir de nuevo la página o la aplicación pregunta si quieres continuar donde lo
dejaste. Solo **Descartar** (pregunta antes) empieza de nuevo.

**¿Puedo no escribir los mismos valores cada vez?**
Sí: **Configuración › Valores por defecto / Nube** (registro de HCL, host de DX, contraseña de wpsadmin, clave de IA,
credenciales de la nube) rellenan el paso 4 y las pantallas de la nube. Ver
[Valores por defecto](config-file.es.md#valores-por-defecto).

**No tengo Kubernetes. ¿Qué entorno elijo?**
- **Tu PC con Windows y WSL2** (recomendado): un k3s de un nodo que aprovecha al máximo tu máquina. Al menos 24 GB de RAM
  y 8 núcleos; los portátiles modernos suelen ser suficientes. Sin cuenta en la nube.
- **Una máquina Linux**: si ya tienes un servidor Linux o una VM con al menos 24 GB de RAM y 8 núcleos.
- **AWS**: si prefieres la nube de AWS o quieres que el entorno sea accesible desde Internet. Una instancia EC2
  (~0,89 USD/hora), Amazon EKS (~1,08 USD/hora) o ROSA (~2 USD/hora, experimental).

**¿Cómo elimino el entorno de AWS al terminar?**
Borra el entorno al terminar: desde la página (**Borrar todo ahora**) o con el script `*-destroy.sh`. Todo lo que crea el
instalador lleva la etiqueta `dx-installer=<nombre>`, y los scripts comprueban que no quede nada. Ver
[Entornos de AWS](aws.es.md).

**¿Qué es el modo Webinar · Laboratorios prácticos?**
Reproduce el webinar de HCL «Deploy HCL DX Compose in Minutes» (12/11/2026), presentado con EUROPESIP, para practicar
sus laboratorios, en dos fases: `prepare.sh` instala todos los pre-requisitos salvo
LiteLLM y se detiene; el día de la demo, `demo.sh` ejecuta las etapas 0 a 5 (Pre-requisitos, Base DX, LDAP, Base de
datos externa, Asistente de IA, Búsqueda), mostrando cada comando y esperando a Enter. Incluye el guion del presentador
en Word. Mira [el webinar oficial de HCL](https://www.youtube.com/watch?v=3_Ayv9HaslQ) y [cada laboratorio en un vídeo](https://www.youtube.com/playlist?list=PLZPHCOJUvpGo) (en esa lista se irán añadiendo
vídeos nuevos de funciones avanzadas que no se ven en el webinar, por ejemplo HCL DX Leap o Foundry).

**¿Se envían mis credenciales a algún sitio?**
La instalación se genera en tu navegador: lo que escribes en sus pasos no se envía a ningún servidor. Las claves de AWS
solo van al servidor del propio instalador (el contenedor o pod que tú ejecutas) cuando le pides crear o borrar un
entorno de AWS, y solo para esa operación, nunca a disco ni a los logs. El código es público para que lo compruebes, y
sin las funciones de AWS el instalador puede funcionar sin ninguna salida a Internet. Detalle: [Seguridad](security.es.md).

**¿Cómo lo uso de forma más segura?**
Usa la imagen original de EUROPESIP (o constrúyela desde el código), activa su autenticación si es accesible desde
fuera, y usa credenciales efímeras (session tokens de AWS, el código de dispositivo de Red Hat, una clave de OpenRouter
con límite) o rótalas al acabar la instalación. Ver [Seguridad](security.es.md).

**¿Debo proteger la página?**
Sí, si la máquina o el clúster donde lo despliegas es accesible desde fuera: activa su usuario y contraseña
(`auth.enabled=true` con Helm, `AUTH_USER` / `AUTH_PASSWORD` con Docker). Ver [Docker y Helm](deploy.es.md).

**¿Funciona con OpenShift?**
Sí: elige OpenShift para tu propio clúster, o crea un clúster ROSA en AWS (experimental).

**¿Y el asistente de configuración de los labs?**
Este instalador lo sustituye. El asistente de los [laboratorios de HCL DX Compose](https://github.com/europesip/hcl-dx-compose-labs)
está congelado; las guías de los labs siguen siendo la referencia para aprender cada paso a mano.

**¿Puedo dejar las contraseñas fuera del zip?**
Sí: en el despliegue Personalizado, elige OpenBao en *CI/CD avanzado* y después *Usar el gestor de secretos* en la página
de credenciales. Solo se pide tu usuario de Harbor; el operador da de alta los secretos en OpenBao. Ver
[CI/CD avanzado: OpenBao](openbao.es.md) (también cómo desbloquearlo tras un reinicio y por qué cambiar una contraseña
de DX necesita un `helm upgrade`).

**¿Cuánta CPU y memoria necesito?**
El requisito de HCL (~8 CPU, ~14 GiB) cubre solo el software de HCL. Los pre-requisitos (OpenLDAP, PostgreSQL, LiteLLM) y
los extras (Keycloak, OpenBao, Argo CD, ÓRBITA...) se suman: el instalador muestra la estimación al elegir las opciones, y
RUNBOOK.md la repite. Todo junto pide unas 9,3 CPU y 20,6 GiB (busca ~13 CPU y ~27 GiB libres).

**¿Puedo usar mi propio repositorio de imágenes (Harbor, Quay...) en lugar de HCL Harbor?**
Sí: en la página de credenciales, *Usar otro repositorio de imágenes*. Es habitual en entornos air-gapped, donde el equipo
de seguridad controla y analiza cada imagen. El repositorio debe tener ya una copia de las imágenes y charts de HCL con los
mismos nombres y rutas que en hclcr.io (o hacer de proxy / mirror de hclcr.io); si no, cambia las rutas de las imágenes en
los custom values antes de instalar. Con *Solo las imágenes de HCL* (por defecto) las imágenes de terceros (OpenLDAP,
PostgreSQL, LiteLLM...) siguen viniendo de sus registros públicos; elige *Todas las imágenes y charts* para una
instalación air-gapped en la que nada viene de un registro público: [air-gapped.es.md](air-gapped.es.md).

**¿Puedo cambiar la zona horaria de DX, o desactivar el comprobador de requisitos de HCL?**
Sí: *Avanzado › Ajustes de DX* en la página de detalles. La zona horaria (nombre IANA, `Europe/Madrid` por defecto) fija
`TZ` en todos los contenedores de DX y en Search: los logs y las tareas programadas la siguen; sin ella los contenedores
van en UTC. Con sindicación de WCM o DAM Staging, todos los entornos de DX deben usar la misma zona horaria. El
comprobador de requisitos (activado por defecto, como en el chart de HCL) es un sidecar en los pods con volúmenes (DAM,
Persistence Node) que los comprueba cada día a las 08:00 y escribe el resultado en su log
(`kubectl logs <pod> -c prereqs-checker`); nunca bloquea un pod.

**¿Pueden los usuarios de DX entrar con Keycloak?**
Sí: *Keycloak* en la sección avanzada del despliegue Personalizado (necesita el OpenLDAP de la etapa 2, no OpenBao). Lo
que hizo falta para que funcionase: [Software de terceros](third-party.es.md).

 opciones, entornos o idiomas?**
Sí, las contribuciones son bienvenidas: abre un issue o un pull request. [Cómo funciona](how-it-works.es.md) explica el
código.

**¿Quién nos puede ayudar en un proyecto real?**
EUROPESIP: instalación, dimensionamiento, migración desde HCL DX tradicional, integraciones y soporte.
https://www.europesip.com · info@europesip.com
