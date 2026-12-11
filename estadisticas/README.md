# Estadísticas privadas de Mi Estudio

El panel muestra las visitas aceptadas, las conexiones distintas por día y las redes IPv4 /24 o IPv6 /48 más frecuentes. La IP completa se usa en memoria para deduplicar mediante HMAC diario. Solo se guardan el hash, la red truncada, el día y el contador. Una tarea diaria borra los registros de más de 30 días. El navegador pide permiso desde Ajustes y respeta GPC y DNT.

## Publicar desde GitHub

1. En Cloudflare, copia el ID de tu cuenta y genera un token de API para esa cuenta con **Workers Admin** y **D1: Edit**. El alcance **Entire Account** permite crear el Worker y la base de datos. Revisa que el resumen enumere solo esos permisos. Si el Worker ya existe, puedes usar **Workers Editor** para actualizarlo.
2. Abre **Settings → Secrets and variables → Actions** en el repositorio. Usa las pestañas **Variables** y **Secrets** de esa página para crear estas entradas de repositorio.

   | Pestaña | Nombre exacto | Valor |
   | --- | --- | --- |
   | Variables | `CLOUDFLARE_ACCOUNT_ID` | ID de tu cuenta Cloudflare, de 32 caracteres hexadecimales |
   | Secrets | `CLOUDFLARE_API_TOKEN` | Token de API de Cloudflare con permiso para Workers y D1 |
   | Secrets | `MI_ESTUDIO_ADMIN_CODE` | Código para entrar al panel, de 12 a 128 caracteres |
3. En **Actions → Publicar administración**, pulsa **Run workflow** en `main`. El flujo reutiliza o crea la base D1, aplica el esquema y comprueba la página de acceso. En el resumen del flujo aparece la dirección HTTPS del Worker. Si falta algún dato, la comprobación inicial indica su nombre en **Annotations**.
4. Pon esa dirección en `serviceUrl` dentro de `analytics-config.json` en la rama `main`. Cuando se publique la web, mantén pulsado el logo durante cinco segundos para entrar.

[Crear el token](https://dash.cloudflare.com/profile/api-tokens) · [Configurar GitHub Actions](https://github.com/kamaleon69/mi-estudio/settings/secrets/actions) · [Abrir Publicar administración](https://github.com/kamaleon69/mi-estudio/actions/workflows/desplegar-administracion.yml)

### Publicar desde un ordenador

Desde el repositorio, ejecuta `npx wrangler login` y después `bash estadisticas/desplegar.sh`. Necesitas Node.js, Python 3, jq y curl. El script pide el código de administrador en la terminal y muestra la dirección cuando acaba. Introduce esa dirección en `analytics-config.json` con el paso anterior.

El código distingue mayúsculas de minúsculas. La sesión dura ocho horas y el formulario limita los intentos a cinco por red cada quince minutos. **Cerrar sesión** elimina la sesión del navegador. Cambiar cualquiera de los dos secretos de administración invalida las sesiones existentes.

## Configurar donaciones

Abre `https://<worker>/admin/donaciones` con las mismas credenciales del panel. Pega los enlaces públicos de Buy Me a Coffee, PayPal, Patreon o Ko-fi que quieras ofrecer. Si una entidad social te ha facilitado un código de donaciones de Bizum, puedes añadirlo. Guarda los enlaces. Los campos vacíos desaparecen de la página **Apoyar**.

Si ya habías desplegado el panel, vuelve a aplicar el esquema antes de actualizar el Worker. El esquema conserva las estadísticas y añade el registro temporal de intentos de acceso. La página Apoyar usa solo los datos públicos que hayas guardado. Las claves del panel y las credenciales de las plataformas de pago se mantienen fuera del formulario.

Puedes consultar una [vista de ejemplo del panel](https://kamaleon69.github.io/mi-estudio/ayuda/administracion/) con datos ficticios. El panel real se abre en el Worker y pide la contraseña de administrador.
