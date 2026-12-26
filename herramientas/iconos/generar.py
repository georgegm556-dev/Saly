#!/usr/bin/env python3
"""Iconos propios de Saly. Familia «burbuja»: piezas sólidas en cuadrícula de 24, esquinas redondas y la esquina
inferior izquierda en punta (la colita del logo). Los detalles son cortes, no líneas.
Uso: python3 generar.py  → imprime JSON {nombre: path}.  Requiere: pip install skia-pathops"""
import json, math, pathops
from pathops import Path, PathOp, op, LineCap, LineJoin
K=.5523
def bub(x,y,w,h,r=5,bl=1.3,tl=None,tr=None,br=None):
    tl=r if tl is None else tl; tr=r if tr is None else tr; br=r if br is None else br
    p=Path(); q=p.getPen(); k=1-K
    q.moveTo((x+tl,y)); q.lineTo((x+w-tr,y)); q.curveTo((x+w-tr*k,y),(x+w,y+tr*k),(x+w,y+tr))
    q.lineTo((x+w,y+h-br)); q.curveTo((x+w,y+h-br*k),(x+w-br*k,y+h),(x+w-br,y+h))
    q.lineTo((x+bl,y+h)); q.curveTo((x+bl*k,y+h),(x,y+h-bl*k),(x,y+h-bl))
    q.lineTo((x,y+tl)); q.curveTo((x,y+tl*k),(x+tl*k,y),(x+tl,y)); q.closePath(); return p
def rr(x,y,w,h,r): return bub(x,y,w,h,r,r)
def cir(x,y,r): return bub(x-r,y-r,2*r,2*r,r,r)
def ln(w,*pts,closed=False):
    p=Path(); q=p.getPen(); q.moveTo(pts[0])
    for a in pts[1:]:
        q.curveTo(*a) if isinstance(a[0],tuple) else q.lineTo(a)
    q.closePath() if closed else q.endPath()
    p.stroke(w,LineCap.ROUND_CAP,LineJoin.ROUND_JOIN,4); p.convertConicsToQuads(.02); p.simplify(); return p
def pol(rad,*pts):
    """Polígono con esquinas redondeadas: relleno + trazo."""
    p=Path(); q=p.getPen(); q.moveTo(pts[0])
    for a in pts[1:]: q.curveTo(*a) if isinstance(a[0],tuple) else q.lineTo(a)
    q.closePath()
    return U(p,ln(rad*2,*pts,closed=True)) if rad else p
def U(*a):
    r=a[0]
    for b in a[1:]: r=op(r,b,PathOp.UNION)
    return r
def D(a,*bs):
    for b in bs: a=op(a,b,PathOp.DIFFERENCE)
    return a
def N(a,b): return op(a,b,PathOp.INTERSECTION)
def star(R,r,rad,cy=12.6):
    return pol(rad,*[(12+(R if i%2==0 else r)*math.sin(i*math.pi/5),cy-(R if i%2==0 else r)*math.cos(i*math.pi/5)) for i in range(10)])
C=2.1  # ancho de los cortes
ck=lambda x,y,s=1,w=C: ln(w,(x-3.3*s,y+.1*s),(x-.9*s,y+2.5*s),(x+3.5*s,y-2.3*s))
logo=U(bub(2.4,3,19.2,14.6,5,5),pol(.7,(7,15),(7,20.8),(12.4,17)))
heartp=lambda rad,s=0:pol(rad,(12,19.9-s),((5.6,15.6),(3.9-0+s,12.6),(3.9+s,9.4)),((3.9+s,6.9),(5.8+s*.6,5.1+s),(8.1,5.1+s)),((9.8,5.1+s),(11.2,6),(12,7.4+s*.6)),((12.8,6),(14.2,5.1+s),(15.9,5.1+s)),((18.2-s*.6,5.1+s),(20.1-s,6.9),(20.1-s,9.4)),((20.1-s,12.6),(18.4,15.6),(12,19.9-s)))
person=lambda cx,hy,hr,by,bw,bh:U(cir(cx,hy,hr),bub(cx-bw/2,by,bw,bh,min(bw/2,bh-2.7),1.2,br=2.6))
drop=lambda:None
gota=pol(0,(12,22.2),((8.4,19),(4,14.6),(4,10)),((4,5.4),(7.5,2),(12,2)),((16.5,2),(20,5.4),(20,10)),((20,14.6),(15.6,19),(12,22.2)))
cruz=lambda x,y,a=2.7,w=2.3:U(ln(w,(x-a,y),(x+a,y)),ln(w,(x,y-a),(x,y+a)))
lup=D(cir(10.4,10.4,7.6),cir(10.4,10.4,4.7))
I={}
I['discover']=D(pol(1.6,(4.6,10.6),(12,4.4),(19.4,10.6),(19.4,19.4),(4.6,19.4)),bub(9.5,13.4,5,9,2.5,0,br=0))
I['discover']=U(I['discover'],pol(.3,(3.3,16),(6,16),(6,20.7),(3.3,20.7)))
I['leaf']=D(bub(3.6,3.6,16.8,16.8,13,1.2,tl=13,tr=1.6,br=13),ln(C,(3.4,20.6),(13.6,10.4)))
I['cal']=D(U(bub(3,4.2,18,16.8,5),ln(2.8,(8,3.4),(8,6)),ln(2.8,(16,3.4),(16,6))),ln(1.9,(1,10),(23,10)),rr(13.4,13.2,4.2,4.2,1.4))
I['user']=person(12,7.2,4.6,13.2,17,8)
I['card']=D(bub(2,4.6,20,14.8,4.6),ln(2.2,(0,9.6),(24,9.6)),ln(C,(6.4,15),(10.4,15)))
I['steth']=D(bub(3,3,18,18,6),cruz(12,12,3.9,2.8))
I['hosp']=D(U(bub(3,3,12,18,3.6,1.3,br=0),bub(13.6,10,7.6,11,2.8,0,br=2)),cruz(9,8.8,2.1,2),bub(7.2,15.4,3.6,7,1.8,0,br=0),ln(1.6,(15.9,8),(15.9,23)))
I['pin']=D(gota,cir(12,9.9,3.1))
I['shield']=D(pol(1.6,(4.6,5.6),(12,3.6),(19.4,5.6),(19.4,11.4),((19.4,15.8),(16.4,19),(12,20.6)),((7.6,19),(4.6,15.8),(4.6,11.4))),ck(12,12))
I['lock']=D(U(bub(3.6,10,16.8,11.4,4.4),D(rr(6.8,2.4,10.4,14,5.2),rr(9.5,5.1,5,14,2.5))),ln(2.4,(12,14.6),(12,16.8)))
I['verified']=D(logo,ck(12,10.2,1.15,2.4))
I['star']=star(8.7,4.5,1.7)
I['starO']=D(star(8.7,4.5,1.7),star(7.6,3.75,.5))
I['search']=U(lup,ln(3.3,(16.6,16.6),(20.2,20.2)))
I['check']=ln(3.1,(4.6,12.8),(9.6,17.8),(19.4,6.8))
I['x']=U(ln(3,(6,6),(18,18)),ln(3,(18,6),(6,18)))
I['back']=ln(3,(14.8,5.4),(8.2,12),(14.8,18.6))
I['chev']=ln(3,(9.2,5.4),(15.8,12),(9.2,18.6))
I['caretUp']=ln(3,(5.4,15.4),(12,8.8),(18.6,15.4))
I['caretDown']=ln(3,(5.4,8.6),(12,15.2),(18.6,8.6))
I['video']=U(bub(1.8,5.2,13.6,13.6,4.4),pol(1.2,(18.2,10.6),(21,8.8),(21,15.2),(18.2,13.4)))
I['family']=U(person(8.6,7.6,3.9,12.8,13.6,7.6),D(person(17.4,9.4,2.9,13.8,9.2,6.6),bub(.4,10.8,16.6,12,7,0)))
I['bell']=U(pol(1.3,(4.8,16.2),((6.4,14),(6.2,12),(6.2,9.6)),((6.2,6),(8.6,3.7),(12,3.7)),((15.4,3.7),(17.8,6),(17.8,9.6)),((17.8,12),(17.6,14),(19.2,16.2))),ln(2.8,(10.6,20.6),(13.4,20.6)))
I['doc']=D(bub(4,2.4,16,19.2,4,1.3,tr=8),ln(C,(8.4,12),(15.6,12)),ln(C,(8.4,16.4),(12.8,16.4)))
I['umbrella']=U(D(pol(1.1,(3.3,12.2),((3.3,7),(7,3.6),(12,3.6)),((17,3.6),(20.7,7),(20.7,12.2))),),ln(2.6,(12,11),(12,18.2),((12,19.8),(13,20.6),(14.2,20.6)),((15.4,20.6),(16.3,19.8),(16.3,18.6))))
I['trash']=U(D(bub(4.8,8.6,14.4,13,4),ln(C,(9.8,12.6),(9.8,17.4)),ln(C,(14.2,12.6),(14.2,17.4))),ln(2.7,(4.2,5.6),(19.8,5.6)),ln(2.7,(10,3.6),(14,3.6)))
circ=bub(2.4,2.4,19.2,19.2,9.6,1.6)
I['info']=D(circ,ln(2.5,(12,11.4),(12,16.6)),cir(12,7.4,1.55))
I['warn']=D(circ,ln(2.5,(12,7),(12,12.4)),cir(12,16.6,1.55))
I['sliders']=U(D(ln(2.7,(3.4,7.4),(20.6,7.4)),cir(15,7.4,4.6)),D(ln(2.7,(3.4,16.6),(20.6,16.6)),cir(9,16.6,4.6)),cir(15,7.4,3.2),cir(9,16.6,3.2))
I['dots']=U(cir(5,12,2.1),cir(12,12,2.1),cir(19,12,2.1))
I['globe']=D(circ,ln(1.8,(0,9.2),(24,9.2)),ln(1.8,(0,14.8),(24,14.8)),D(pol(.9,(12,1),((6.2,7),(6.2,17),(12,23)),((17.8,17),(17.8,7),(12,1))),pol(0,(12,3.4),((8.4,8),(8.4,16),(12,20.6)),((15.6,16),(15.6,8),(12,3.4)))))
I['at']=U(D(cir(12,12,4.6),cir(12,12,2)),ln(2.4,(16.3,8),(16.3,13.2),((16.3,17),(21,16.6),(21,12)),((21,6.6),(17,3),(12,3)),((6.8,3),(3,7),(3,12)),((3,17),(6.8,21),(12,21)),((13.8,21),(15.2,20.6),(16.4,20))))
I['services']=D(U(pol(1.6,(10.2,8),(13.8,8),(19.4,18.2),((19.8,19.2),(19.4,19.8),(18.4,19.8)),(5.2,19.8),(4.8,18.2)),rr(8.6,4,6.8,8,1),ln(2.7,(8,3.6),(16,3.6))),cir(10.2,16,1.5),cir(14.2,14,1.15))
I['heart']=heartp(1.3)
I['heartO']=D(heartp(1.3),heartp(.1,1.3))
I['cam']=D(U(bub(2,6.2,20,14.4,4.6),bub(7.4,3.4,9.2,7,2.6,2.6)),D(cir(12,13.2,4.4),cir(12,13.2,2.2)))
I['play']=pol(1.8,(7.6,5.6),(18.4,12),(7.6,18.4))
I['img']=D(bub(2.4,3.6,19.2,16.8,5),cir(8,8.8,1.9),pol(.5,(5.6,16.8),(9.6,12.8),(12.2,15.2),(15.4,11.4),(18.6,16.8)))
ojo=pol(1,(2.4,12),((4.6,7.8),(8,5.8),(12,5.8)),((16,5.8),(19.4,7.8),(21.6,12)),((19.4,16.2),(16,18.2),(12,18.2)),((8,18.2),(4.6,16.2),(2.4,12)))
I['ver']=D(ojo,D(cir(12,12,4),cir(12,12,1.9)))
I['ocultar']=U(D(I['ver'],ln(6.4,(4.6,3.8),(19.4,20.2))),ln(2.5,(4.6,3.8),(19.4,20.2)))
alt=pol(1.4,(3.6,9.6),(6.8,9.6),(11.4,5.6),(11.4,18.4),(6.8,14.4),(3.6,14.4))
I['sonidoOn']=U(alt,ln(2.5,(16,9.2),((17.4,10.8),(17.4,13.2),(16,14.8))),ln(2.5,(19.2,6.4),((22,9.6),(22,14.4),(19.2,17.6))))
I['sonidoOff']=U(alt,ln(2.6,(16.4,9.6),(21.2,14.4)),ln(2.6,(21.2,9.6),(16.4,14.4)))
I['tel']=D(bub(5.4,1.8,13.2,20.4,4),ln(1.9,(10.8,18.6),(13.2,18.6)))
I['sol']=U(cir(12,12,4.8),*[ln(2.5,(12+8.3*math.cos(a),12+8.3*math.sin(a)),(12+9.5*math.cos(a),12+9.5*math.sin(a))) for a in [i*math.pi/4 for i in range(8)]])
I['luna']=D(cir(11.4,12.6,9),cir(16.8,8,7.4))
def path(p):
    f=lambda v:('%.2f'%v).rstrip('0').rstrip('.') or '0'
    f2=lambda v:'0' if f(v)=='-0' else f(v)
    o=''
    for verb,pts in p.segments:
        a=' '.join(f2(c) for q in pts for c in q)
        if verb=='moveTo': o+='M'+a
        elif verb=='lineTo': o+='L'+a
        elif verb=='curveTo': o+='C'+a
        elif verb=='qCurveTo':
            # puntos implícitos de TrueType
            P=list(pts)
            for i in range(len(P)-1):
                e=P[i+1] if i==len(P)-2 else ((P[i][0]+P[i+1][0])/2,(P[i][1]+P[i+1][1])/2)
                o+='Q'+' '.join(f2(c) for q in (P[i],e) for c in q)
        else: o+='Z'
    return o
out={}
for k,p in I.items():
    p.convertConicsToQuads(.02); p.simplify(fix_winding=True); out[k]=path(p)
print(json.dumps(out))
