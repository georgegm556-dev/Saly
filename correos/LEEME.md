# Correos de la cuenta de Saly

Dos correos: **confirmar cuenta** y **cambiar contraseña**. Desde el 30 de diciembre de 2026 salen de **Saly** (`saly.avisos@gmail.com`) en producción, con estas plantillas. «Olvidé mi contraseña» se probó de punta a punta con una cuenta real; falta probar una cuenta nueva. El proyecto de pruebas sigue con el servicio de Supabase.

**Por qué se cambió:** según [Supabase](https://supabase.com/docs/guides/auth/auth-smtp), ese servicio solo entrega a direcciones del equipo del proyecto y tiene un tope de 2 correos por hora en cualquier plan. Un paciente o doctor nuevo puede quedarse sin su correo. Además, los proyectos gratis creados después del 3 de junio de 2026 no pueden editar las plantillas hasta conectar un correo propio.

## Dos caminos

| | Gmail de Saly | Dominio propio + Resend |
|---|---|---|
| Se ve así | **Saly** · saly…@gmail.com | **Saly** · hola@tudominio |
| Costo | Gratis | El dominio al año; Resend gratis hasta 3,000 al mes (100 al día) |
| Tope | 500 al día | 100 al día en el plan gratis |
| Sirve también para los avisos de citas (actualización 30) | No | Sí |

El de Gmail es para empezar. No usar el correo personal ni el de la empresa: el remitente lo ven todos.

## Pasos en Supabase (los hace o autoriza Arumi; son cambios en producción)

1. **Correo que manda**
   - Gmail: crear la cuenta, activar la verificación en dos pasos y crear una contraseña de aplicación en `myaccount.google.com/apppasswords`.
   - Resend: verificar el dominio y crear una clave SMTP.
2. **Authentication › Emails › SMTP Settings › Enable custom SMTP**
   - Nombre: `Saly`. Remitente: el correo del paso 1.
   - Gmail: `smtp.gmail.com`, puerto `465`, usuario = el correo completo.
   - Resend: `smtp.resend.com`, puerto `465`, usuario = `resend`.
   - La contraseña la escribe Arumi. Nunca en el chat ni en el repositorio.
3. **Authentication › Emails › Templates**

| Plantilla de Supabase | Asunto | Archivo |
|---|---|---|
| Confirm signup | Confirma tu correo para entrar a Saly | `confirmar-cuenta.html` |
| Reset password | Elige otra contraseña para Saly | `cambiar-contrasena.html` |

4. **Authentication › Rate Limits:** al conectar el correo propio queda en 30 por hora. Subirlo si hace falta.
5. **Authentication › URL Configuration:** en *Redirect URLs* deben estar `https://georgegm556-dev.github.io/Saly/` y la misma con `?asistente=*`.
6. **Probar** con un correo que no sea del equipo: crear cuenta, tocar el botón, entrar; luego «Olvidé mi contraseña».

Conviene hacerlo primero en el proyecto de pruebas (`vysqslajstqbqivlenni`).

## Si dejan de salir

Supabase › Logs › Auth, filtro *Error*. Lo que contesta Gmail:

- `534 5.7.9 Application-specific password required`: se guardó la contraseña normal. Crear otra de aplicación y pegarla en SMTP Settings.
- `535 5.7.8 Username and Password not accepted`: la de aplicación está mal escrita o se borró. Cambiar la contraseña del Gmail borra las de aplicación.

Mientras falle, nadie puede confirmar una cuenta nueva ni recuperar su contraseña.

## Cómo funciona el botón

Lleva a la app con `#verificar=<tipo>.<clave>`. La app lo confirma (`usarEnlaceCorreo`) y borra la clave de la dirección. Así el enlace dice Saly y no Supabase, y un antivirus que abre enlaces no lo gasta. **La app tiene que estar publicada con ese cambio antes de pegar las plantillas.**

Para cambiar textos o el logo: editar `generar.py`, correr `python3 correos/generar.py` y volver a pegar. Prueba: `tests/t60.mjs`.
