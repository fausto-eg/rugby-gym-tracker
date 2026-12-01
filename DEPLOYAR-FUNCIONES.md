# Activar la eliminación definitiva de usuarios

La interfaz ya incluye la opción **Eliminar definitivamente**, pero la operación segura se ejecuta en Firebase Cloud Functions, no desde el navegador.

## Requisitos

- Tener instalado Node.js 20 o superior.
- Tener Firebase CLI.
- El proyecto Firebase debe estar en el plan **Blaze** (facturación habilitada), requerido para desplegar Cloud Functions.

## Despliegue (una sola vez)

Desde la carpeta raíz del repositorio:

```bash
npm install -g firebase-tools
firebase login
firebase use rugby-gym-tracker-privado
firebase deploy --only functions
```

Firebase instalará las dependencias declaradas en `functions/package.json` durante el despliegue.

## Qué hace la función

- Solo acepta solicitudes de usuarios autenticados que tengan documento en `admins/{uid}`.
- Impide eliminar la propia cuenta desde el panel y protege las cuentas administradoras.
- Quita al usuario de las listas de jugadores de los entrenadores.
- Si era entrenador, elimina sus permisos y retira las rutinas que había asignado a otros jugadores.
- Elimina el perfil y todas las subcolecciones de Firestore del usuario.
- Elimina su cuenta de Firebase Authentication.

La pantalla exige confirmar dos veces: primero aceptar la advertencia y después escribir exactamente `ELIMINAR`.

**Importante:** hasta que Cloud Functions esté desplegada, la opción aparecerá en el panel pero la eliminación no podrá completarse. No borres manualmente documentos ni cuentas para probarla.
