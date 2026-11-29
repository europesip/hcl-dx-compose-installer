<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<!-- Copyright (c) 2026 EUROPESIP -->
# Security policy

**English** · Español below

## Supported versions

Security fixes go into the **latest release** of DX Installer Wizard, by EUROPESIP (container image, Helm chart and
desktop app). Please check that the problem still happens with the latest release before you report it.

## Reporting a vulnerability

**Do not open a public issue, discussion or pull request for a security problem.** Report it privately, by one of:

- **GitHub private vulnerability reporting:** the **Security** tab of the repository → **Report a vulnerability**
  (when it is enabled), or
- **e-mail to info@europesip.com**, with "Security" in the subject.

Please include what is affected (version, image tag or desktop app, how it runs), the steps to reproduce it, the
impact you expect and, if you have one, a proposed fix. Do not include real credentials, kubeconfigs or customer
data: use placeholders.

We confirm that we received the report within **5 business days**, keep you informed while we analyse and fix it,
and agree with you when the details are published. We credit you in the release notes unless you prefer otherwise.

## Scope

In scope: the code of this repository (page, server, generation engine, generated scripts, chart, container image and
desktop app). Problems of HCL DX Compose itself, of its images or Helm charts, go to HCL Support
(https://support.hcl-software.com/); problems of other third-party tools go to their projects.

How the installer handles credentials is described in [docs/security.md](docs/security.md).

---

# Política de seguridad

## Versiones con soporte

Las correcciones de seguridad se publican en la **última versión** de DX Installer Wizard, by EUROPESIP (imagen de
contenedor, chart de Helm y aplicación de escritorio). Comprueba que el problema sigue ocurriendo con la última versión
antes de comunicarlo.

## Cómo comunicar una vulnerabilidad

**No abras una issue, una discusión ni un pull request públicos por un problema de seguridad.** Comunícalo en
privado, de una de estas formas:

- **Comunicación privada de vulnerabilidades de GitHub:** pestaña **Security** del repositorio → **Report a
  vulnerability** (cuando esté activada), o
- **correo a info@europesip.com**, con "Security" en el asunto.

Indica qué está afectado (versión, etiqueta de la imagen o aplicación de escritorio, cómo se ejecuta), los pasos para
reproducirlo, el impacto que esperas y, si la tienes, una propuesta de corrección. No incluyas credenciales reales,
kubeconfigs ni datos de clientes: usa valores de ejemplo.

Confirmamos la recepción en un plazo de **5 días laborables**, te mantenemos informado mientras lo analizamos y
corregimos, y acordamos contigo cuándo se publican los detalles. Te mencionamos en las notas de la versión salvo que
prefieras lo contrario.

## Alcance

Dentro del alcance: el código de este repositorio (página, servidor, motor de generación, scripts generados, chart,
imagen de contenedor y aplicación de escritorio). Los problemas del propio HCL DX Compose, de sus imágenes o charts de
Helm van al soporte de HCL (https://support.hcl-software.com/); los de otras herramientas de terceros, a sus
proyectos.

Cómo trata el instalador las credenciales se describe en [docs/security.es.md](docs/security.es.md).
