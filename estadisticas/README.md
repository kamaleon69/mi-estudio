# Estadísticas privadas de Mi Estudio

El panel muestra las visitas aceptadas, las conexiones distintas por día y las redes IPv4 /24 o IPv6 /48 más frecuentes. La IP completa se usa en memoria para deduplicar mediante HMAC diario. Solo se guardan el hash, la red truncada, el día y el contador. Una tarea diaria borra los registros de más de 30 días. El navegador pide permiso desde Ajustes y respeta GPC y DNT.

1. En tu cuenta de Cloudflare, crea una base D1 llamada `mi-estudio-estadisticas` y copia su ID a `wrangler.toml`.
2. En esta carpeta aplica el esquema con `npx wrangler d1 execute mi-estudio-estadisticas --remote --file=schema.sql` y despliega con `npx wrangler deploy`.
3. Guarda una contraseña única de al menos 24 caracteres en `ADMIN_PASSWORD` y un secreto distinto de al menos 32 caracteres en `VISITOR_SECRET`. Usa `npx wrangler secret put ADMIN_PASSWORD` y `npx wrangler secret put VISITOR_SECRET`. Guarda ambos en tu gestor de contraseñas.
4. En `analytics-config.json`, indica la URL HTTPS raíz del Worker. Eso muestra la opción de compartir estadísticas. Mientras ese valor esté vacío, la web no envía visitas.
5. Abre `https://<worker>/admin` e inicia sesión como `admin`. El panel solo existe en el Worker. No hay un enlace desde el menú público.

[Configurar D1](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [Secretos de Workers](https://developers.cloudflare.com/workers/configuration/secrets/)

## Configurar donaciones

Abre `https://<worker>/admin/donaciones` con las mismas credenciales del panel. Pega los enlaces públicos de Buy Me a Coffee, PayPal, Patreon o Ko-fi que quieras ofrecer. Si una entidad social te ha facilitado un código de donaciones de Bizum, puedes añadirlo. Guarda los enlaces. Los campos vacíos desaparecen de la página **Apoyar**.

Si ya habías desplegado el panel, vuelve a aplicar el esquema antes de actualizar el Worker. El esquema conserva las estadísticas y añade la tabla de configuración. La página Apoyar usa solo los datos públicos que hayas guardado. Las claves del panel y las credenciales de las plataformas de pago se mantienen fuera del formulario.

Puedes consultar una [vista de ejemplo del panel](../ayuda/administracion/) con datos ficticios. El panel real se abre en el Worker y pide la contraseña de administrador.
