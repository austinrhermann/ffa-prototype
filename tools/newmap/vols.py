# The new room and tunnel (Blender coords), from James's "fort - courtyard". Each volume is the 8 corners of a convex block: sections (a, b) along the way
import numpy as np
E=.08
def box(x0,x1,y0,y1,z0,z1): return [(x,y,z) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)]
def carve():
    e=E; f=.10
    return {
     'room':box(-9.58-e,-5.50,-2.23-e,2.57+e,33.51-f,35.69+e),
     'door':box(-10.2,-9.5,1.21-e,2.41+e,33.51-f,35.56+e),
     'corr':box(-11.99-e,-10.14+e,-2.2,2.57+e,33.46-f,35.69+e),
     'slope1':[(x,y,z) for x in(-11.99-e,-10.15+e) for (y,zs) in((-2.1,(33.46-f,35.78)),(-6.45,(30.2-f,32.5))) for z in zs],
     'land':box(-11.99-e,-10.2+e,-8.2-e,-6.3,30.24-f,32.42+e),
     'slope2':[(x,y,z) for y in(-8.19-e,-6.4+e) for (x,zs) in((-11.9,(30.25-f,32.5)),(-15.8,(27.42-f,29.69))) for z in zs],
     'out':box(-21.9,-15.7,-8.17-e,-6.40+e,27.43-f,29.61+e),
     'hall':box(-8.72,-5.43,-4.40,7.12,36.86,40.16),
    }
def smax(a,b,k=.25):
    h=np.clip(.5+.5*(a-b)/k,0,1); return b+(a-b)*h+k*h*(1-h)
def berm(x,y):
    roof=np.where(x<-15.73,29.61,29.61+(x+15.73)*.75); top=roof+.55
    d=np.maximum(0,-8.55-y); t=top-1.45*d
    t=np.where(y>-6.2,t-1.2*(y+6.2),t)           # runs into the hill on the uphill side
    return np.where(x<-20.1,t-6*(-20.1-x),t)      # ends in a steep bank at the mouth
