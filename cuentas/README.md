# Cuentas privadas de Mi Estudio

1. Crea un proyecto en [Firebase](https://console.firebase.google.com/) y añade una aplicación web. En Authentication, activa Google y Correo electrónico/contraseña. Añade `kamaleon69.github.io` a Dominios autorizados y configura el correo de asistencia para el proveedor de Google.
2. Crea una base Cloud Firestore en modo producción. En esta carpeta, despliega las reglas con `npx firebase-tools deploy --only firestore:rules,firestore:indexes --project TU_PROYECTO` antes de activar la cuenta en Mi Estudio. Estas reglas están pensadas para una base dedicada al proyecto.
3. Copia el objeto de configuración pública de la aplicación a `account-config.json`, dentro de `firebase`, y publícalo. Incluye `apiKey`, `authDomain`, `projectId` y `appId`. Conserva las credenciales de administración en Firebase.
4. En Mi Estudio, abre **Ajustes → Cuenta y sincronización**. Inicia sesión, verifica el correo si te has registrado con contraseña y pulsa **Activar sincronización** en cada dispositivo. Empieza por el que ya tenga las tareas. Las reglas permiten leer un documento solo al titular autenticado con correo verificado.

La cuenta sincroniza tus listas de Moodle, Classroom y Electude, tareas manuales y marcas locales. La extensión y el marcador siguen leyendo las actividades desde las sesiones de la plataforma, con independencia de la cuenta usada para sincronizar Mi Estudio. Los datos se actualizan cuando cambia la lista, al volver a la pestaña y cada minuto y medio mientras está visible.

Los borradores del editor, adjuntos, credenciales de las plataformas y claves de IA se quedan en el dispositivo. Si cierras sesión, tu copia local sigue disponible. El acceso de administrador usa su propio código y servidor.

[Google en Firebase](https://firebase.google.com/docs/auth/web/google-signin) · [Correo y contraseña](https://firebase.google.com/docs/auth/web/password-auth) · [Reglas de Firestore](https://firebase.google.com/docs/firestore/security/get-started)
