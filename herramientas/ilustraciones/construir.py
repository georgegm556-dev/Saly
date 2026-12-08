# Uso: python3 herramientas/ilustraciones/construir.py
# Convierte SVG fuente con clases cortas a SVG con estilos en línea y variables CSS (para modo oscuro vía <use>).
import re, sys, os, glob
TOK={
 's':'stroke:var(--il-trazo,#173C3A);stroke-width:var(--il-grosor,2.4);stroke-linecap:round;stroke-linejoin:round',
 'sf':'stroke:var(--il-trazo,#173C3A);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round',
 'st':'stroke:var(--il-turq,#087F79);stroke-width:var(--il-grosor,2.4);stroke-linecap:round;stroke-linejoin:round;fill:none',
 'n':'fill:none',
 'fcl':'fill:var(--il-cielo,#087F79)',
 'sa':'stroke:var(--il-trazo,#173C3A);stroke-width:9;stroke-linecap:round;stroke-linejoin:round;fill:none',
 'sak':'stroke:var(--il-piel1,#E8B898);stroke-width:4.4;stroke-linecap:round;stroke-linejoin:round;fill:none',
 'sam':'stroke:var(--il-menta,#D7EBE1);stroke-width:4.4;stroke-linecap:round;stroke-linejoin:round;fill:none',
 'sg':'stroke:var(--il-trazo,#173C3A);stroke-width:9;stroke-linecap:round;stroke-linejoin:round;fill:none',
 'stt':'stroke:var(--il-turq,#087F79);stroke-width:var(--il-grosor,2.4)',
 'fo':'fill:var(--il-fondo,#EAF4EF)',
 'fm':'fill:var(--il-menta,#D7EBE1)',
 'fd':'fill:var(--il-durazno,#F2D6C8)',
 'fp':'fill:var(--il-papel,#FFFFFF)',
 'ft':'fill:var(--il-turq,#087F79)',
 'fk1':'fill:var(--il-piel1,#E8B898)',
 'fk2':'fill:var(--il-piel2,#B97A56)',
 'fh':'fill:var(--il-pelo,#173C3A)',
 'fh2':'fill:var(--il-pelo2,#6E3A22)',
 'fi':'fill:var(--il-trazo,#173C3A)',
 'fc':'fill:var(--il-mejilla,#E79A84)',
}
def conv(src):
    def rep(m):
        cls=m.group(1).split(); st=';'.join(TOK[c] for c in cls)
        return f'style="{st}"'
    return re.sub(r'class="([^"]+)"',rep,src)
for f in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)),'fuente','*.svg')):
    t=open(f).read()
    vb=re.search(r'viewBox="([^"]+)"',t).group(1)
    titulo=re.search(r'<title>([^<]*)</title>',t).group(1)
    cuerpo=re.sub(r'^.*?<g id="dibujo">|</g>\s*</svg>\s*$','',t,flags=re.S)
    cuerpo=conv(cuerpo)
    cuerpo=re.sub(r'\n\s*',' ',cuerpo).strip()
    out=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>{titulo}</title><symbol id="ilus" viewBox="{vb}">{cuerpo}</symbol><use href="#ilus"/></svg>\n'
    dst=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','ilustraciones',os.path.basename(f))
    os.makedirs(os.path.dirname(dst),exist_ok=True)
    open(dst,'w').write(out); print(os.path.basename(f),len(out))
