# Activar Google AdSense en la guía pública

Publica únicamente esta guía en un dominio HTTPS separado de la aplicación y en un alojamiento que admita monetización. La guía funciona en GitHub Pages con los anuncios desactivados. En la guía monetizada, el bloque se carga una vez al quedar visible y está identificado como Publicidad. Mantén este bloque al margen de descargas, ajustes, tareas y chat.

1. Añade el dominio de la guía a **Sitios** en [AdSense](https://adsense.google.com/).
2. Copia el identificador de editor `ca-pub-…` a la etiqueta `google-adsense-account` del archivo `index.html`. Añade el nombre del dominio, sin protocolo ni ruta, a la etiqueta `mi-estudio-ads-host`.
3. Crea un bloque de display adaptable y copia su ID a `data-ad-slot`. Activa los mensajes de consentimiento del dominio en **Privacidad y mensajes** con una CMP certificada. Revisa los anuncios automáticos y usa este bloque manual si quieres mantener una única ubicación.
4. Si AdSense solicita `ads.txt`, publica en `https://<dominio>/ads.txt` la línea exacta que te da Google. Usa el archivo de ejemplo como referencia.
5. Solicita la revisión del sitio. El bloque solo puede servir anuncios cuando Google apruebe el sitio.

[Ubicaciones permitidas](https://support.google.com/adsense/answer/1346295) · [Verificación del sitio](https://support.google.com/adsense/answer/12131223) · [Gestión del consentimiento](https://support.google.com/adsense/answer/13554116) · [Publicación de ads.txt](https://support.google.com/adsense/answer/12171244)
