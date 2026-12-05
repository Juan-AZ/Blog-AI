# Abrir el panel de administración desde el navegador (gratis)

El panel funciona dentro de **GitHub Codespaces**, un ordenador en la nube de GitHub. No hay que instalar nada y solo puedes entrar tú, con tu cuenta de GitHub. Con el plan gratuito tienes unas 60 horas al mes con la máquina básica. Cuando no lo uses, se apaga solo.

## La primera vez (unos 3 minutos)

1. En el repositorio, pulsa **Code → Codespaces → Create codespace on main**.
2. Cuando se abra, en la terminal de abajo escribe `npm run admin:setup` y sigue los pasos:
   - Elige un usuario y una contraseña.
   - Escanea la clave con tu app de códigos (Google Authenticator, Authy, 1Password…) y escribe el código de 6 dígitos.
3. Escribe `npm run admin`. Se abrirá el panel en una pestaña nueva.

## Las siguientes veces

1. Entra en [github.com/codespaces](https://github.com/codespaces) y abre el codespace del blog.
2. En la terminal, escribe `npm run admin`.

## Cómo publicar tus cambios

Edita los artículos en el panel. Después, en **Automatización**, pulsa **Sincronizar con GitHub**: la web se actualiza sola en uno o dos minutos.

## Seguridad

- El puerto del panel es **privado**: GitHub solo lo abre para tu cuenta.
- Además, el panel pide tu contraseña y el código de 6 dígitos.
- Las credenciales se guardan dentro de tu codespace (`.admin/`) y nunca se suben al repositorio.
