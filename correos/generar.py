#!/usr/bin/env python3
"""Correos de la cuenta de Saly. Genera confirmar-cuenta.html y cambiar-contrasena.html para pegar en Supabase
(Authentication › Emails › Templates). Uso: python3 correos/generar.py
Las llaves {{ .Algo }} las llena Supabase. El enlace va a la app con #verificar=…; la app lo confirma (usarEnlaceCorreo)."""
import pathlib
AQUI = pathlib.Path(__file__).parent
LOGO = 'https://georgegm556-dev.github.io/Saly/marca/saly-logo-blanco.png'   # al tener dominio propio, cambiar aquí
T = "'Gabarito','Trebuchet MS',Verdana,Arial,sans-serif"
C = "'Rethink Sans','Segoe UI',Helvetica,Arial,sans-serif"

def correo(titulo, asoma, burbuja, texto, boton, tipo, nota):
    url = '{{ .RedirectTo }}#verificar=%s.{{ .TokenHash }}' % tipo
    return f'''<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>{titulo}</title></head>
<body style="margin:0;padding:0;background:#F8F5F0;color:#1F2937;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">{asoma}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F8F5F0"><tr><td align="center" style="padding:20px 12px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
<tr><td bgcolor="#314C9C" style="background:#314C9C;border-radius:28px 28px 0 0;padding:26px 24px 28px">
  <img src="{LOGO}" width="97" height="36" alt="saly" style="display:block;border:0;width:97px;height:36px;color:#FFFFFF;font:500 28px/36px {T}">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px"><tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:22px 22px 22px 6px;padding:14px 20px;color:#1B2A5C;font:500 25px/1.2 {T}">{burbuja}</td></tr></table>
</td></tr>
<tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:0 0 28px 28px;padding:26px 24px 28px;font:400 17px/1.55 {C};color:#1F2937">
  <p style="margin:0 0 22px">{texto}</p>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#314C9C" style="background:#314C9C;border-radius:20px 20px 6px 20px"><a href="{url}" target="_blank" style="display:inline-block;padding:15px 26px;color:#FFFFFF;text-decoration:none;font:500 18px/1.2 {T}">{boton}</a></td></tr></table>
  <p style="margin:22px 0 0;font-size:15px;color:#4B5563">El botón sirve una sola vez y vence pronto. Si no abre, <a href="{url}" target="_blank" style="color:#314C9C">toca aquí</a>.</p>
  <p style="margin:14px 0 0;font-size:15px;color:#4B5563">{nota}</p>
</td></tr>
<tr><td style="padding:18px 24px 0;font:400 14px/1.5 {C};color:#5B6472">Saly nunca te pide tu contraseña por correo. Este mensaje es automático, no hace falta contestarlo.</td></tr>
</table></td></tr></table></body></html>
'''

CORREOS = {
    'confirmar-cuenta': dict(asunto='Confirma tu correo para entrar a Saly', titulo='Confirma tu correo', asoma='Toca el botón y entras directo a tu cuenta.',
        burbuja='Hola. Solo falta un&nbsp;toque.', texto='Confirma que <b style="font-weight:500">{{ .Email }}</b> es tu correo y entras directo a tu cuenta de Saly.',
        boton='Confirmar mi correo', tipo='email', nota='¿No creaste una cuenta en Saly? Ignora este correo y no pasa nada.'),
    'cambiar-contrasena': dict(asunto='Elige otra contraseña para Saly', titulo='Cambia tu contraseña', asoma='Toca el botón y elige una nueva.',
        burbuja='¿Se te olvidó? Pasa.', texto='Pediste cambiar la contraseña de <b style="font-weight:500">{{ .Email }}</b>. Toca el botón y elige una nueva.',
        boton='Elegir otra contraseña', tipo='recovery', nota='¿No lo pediste? Ignora este correo: tu contraseña sigue igual.'),
}
if __name__ == '__main__':
    for n, c in CORREOS.items():
        d = dict(c); asunto = d.pop('asunto'); (AQUI / f'{n}.html').write_text(correo(**d), encoding='utf8'); print(n, '·', asunto)
