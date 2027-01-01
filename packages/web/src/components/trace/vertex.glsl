precision highp float;
attribute vec4 a;
uniform vec2 mouse,hit;
uniform float density,time,aspect,px,stage,dist,power,age;
varying vec4 light;
varying float point;
const float tau=6.2831853;
mat2 turn(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
void main(){
 float u=a.x,v=a.y,h=a.z,t=time*.34;
 bool portrait=aspect<=1.;
 bool dust=stage<0.;
 bool thread=a.w>1.5;
 float near=clamp(-dist,0.,1.);
 float faraway=clamp(dist,0.,1.);
 float d=dist;
 float phase=t+stage*1.63;
 vec2 plane=vec2(0.),center=vec2(0.);
 float depth=0.,haze=1.,spark=h*h*h*h;
 float focal=1.,accent=0.,gleam=1.,whiteStrand=0.;
 if(dust){
   float z=fract(h+time*.014-dist*.24);
   plane=(a.xy-.5)*vec2(2.6,2.6)*(1.6-z*.87);
   plane+=vec2(.022*sin(t+u*30.),.033*cos(t+v*25.));
   depth=.24-z*.35;
   haze=sin(z*3.14159)*(.12+.42*a.w);
   focal=.6+1.3*z;
 }else if(stage==0.){
   float theta=tau*u;
   float strip=v*2.-1.;
   float flow=theta+t*.09+.026*sin(t*.71);
   vec2 r=vec2(cos(theta),sin(theta));
   float swell=.105*sin(flow*3.+strip*2.+t)+.08*cos(5.*theta-strip*1.6-t);
   float radius=1.+.21*strip+swell;
   plane=r*vec2(1.13,.675)*radius;
   plane.y+=.135*sin(3.*theta+t+strip*1.9)+.074*sin(8.*theta-strip*2.9-t);
   if(portrait)plane*=vec2(1.32,.93);
   depth=.115*strip+.105*sin(2.*theta+strip*1.9);
   if(!thread)plane+=r*(h-.55)*(.015+.34*spark*spark);
   plane=turn(-.24*near)*plane;
   center.y=.038;
   accent=.5+.5*cos(3.*theta+1.9*strip-2.6*t);
 }else{
   float x=2.*u-1.,lane=step(.5,v)*2.-1.,f=fract(v*2.)*2.-1.;
   float verify=smoothstep(1.,2.,stage),joinAuthor=smoothstep(2.,3.,stage);
   float commit=smoothstep(3.,4.,stage);
   float gateWeight=verify-joinAuthor;
   float mergeWeight=joinAuthor-commit;
   float shelf=floor(v*4.),row=fract(v*4.)*2.-1.;
   float frontX=fract(time*.205)*3.34-1.67;
   float scatter=0.;
   if(stage<2.){
     float bend=4.4*x-1.45*t+lane*.78;
     float twist=sin(bend+f*1.1);
     float roll=cos(bend+f*1.1);
     plane=vec2(1.32*x+.045*roll,.298*lane+.177*f+.23*twist+.078*sin(7.*x+f-t));
     depth=.14*roll+.09*f;
     scatter=.12;
     accent=.51+.48*sin(bend+2.3*f);
     gleam=thread?1.38:.44+.62*roll*roll*roll*roll;
   }
   if(stage>1.&&stage<3.){
     float q=fract(v*2.);
     vec2 gate;
     float z,ink,glint;
     if(q<.40){
       float band=q*2.5;
       float cell=floor(band*5.);
       float edge=fract(band*5.);
       float radius=.65+.091*cell+.055*edge;
       float side=abs(2.*u-1.);

       float xx=clamp(x*1.42,-1.,1.);
       float yy=1.-.48*min(1.,side*1.42)-.52*max(0.,(side-.704225)*3.381);
       float bevel=cell-2.;
       float shift=.092*bevel+.031*sin(1.8*t+cell*.76);
       gate=vec2(xx*.53*radius+shift,lane*yy*.87*radius+.024*bevel);
       z=.06*bevel-.035*xx;
       ink=.62+.40*cos(cell*1.4+1.6*t+xx);
       glint=(thread?2.45:.49)+.79*step(.81,edge);
       glint*=.83+.24*sin(t*2.+3.*xx+cell);
     }else{
       float r=(q-.4)/.6*2.-1.;
       float lock=smoothstep(-.58,.22,x);
       float curl=sin(5.*x+1.4*r-1.8*t+lane*.61);
       float neck=.56+.44*smoothstep(.04,.58,abs(x));
       float track=mix(r,floor(r*4.+.5)/4.,.78*lock);
       gate=vec2(x*1.38,neck*(lane*(.24+.055*x)+track*.135)+(1.-lock)*(.118*curl+.047*r));
       if(!thread)gate.x=mix(gate.x,floor(gate.x*16.+.5)/16.,lock*.64);
       z=.044*r*(1.-lock);
       ink=.84-.43*lock+.15*curl;
       glint=(.28+.51*smoothstep(.22,.82,abs(x)))*(thread?1.7:1.);
     }
     plane=mix(plane,gate,verify);
     depth=mix(depth,z,verify);
     accent=mix(accent,ink,verify);
     gleam=mix(gleam,glint,verify);
     scatter=mix(scatter,.024,verify);
   }
   if(stage>2.&&stage<4.){
     float inlet=1.-smoothstep(-.88,.21,x);
     float helix=sin(8.*x-2.*t+3.*v);
     float lead=v>.8?.65:(v>.5?.06:-.44);
     float spread=v>.8?(v-.9)*1.3:f*.17;
     float height=lead*inlet+spread*(.43+.64*inlet)+.093*helix;
     vec2 fork=vec2(1.32*x,height+.072*sin(4.*x+t)*inlet);
     plane=mix(plane,fork,joinAuthor);
     depth=mix(depth,.09*cos(8.*x-2.*t+3.*v),joinAuthor);
     gleam=mix(gleam,thread?1.46:.32+.43*inlet+.15*abs(helix),joinAuthor);
     accent=mix(accent,.72+.26*helix,joinAuthor);
     scatter=mix(scatter,.069,joinAuthor);
   }
   if(stage>3.){
     float saved=1.-step(.5,abs(shelf-2.));
     float gx=x,gy=row;
     if(!thread){
       gx=mix(x,floor(x*26.+.5)/26.,.72);
       gy=mix(row,floor(row*8.+.5)/8.,.69);
     }
     bool outline=thread&&abs(row)<.16;
     if(outline){
       gx=clamp(2.-abs(4.*u-1.5)*2.,-1.,1.);
       gy=clamp(2.-abs(4.*u-2.5)*2.,-1.,1.);
     }
     float rim=step(.91,max(abs(x),abs(row)));
     vec2 stack=vec2(gx*.96+.39*gy,(shelf-1.5)*.381-.165*gy+.148*gx);
     plane=mix(plane,stack,commit);
     depth=mix(depth,-.083*gy+.027*shelf,commit);
     float shine=1.-smoothstep(.0,.11,abs(x-frontX+.12*row));
     gleam=mix(gleam,outline?1.10+saved*1.56:(.32+saved*.67)*(1.+rim*1.42+shine*saved*.9),commit);
     accent=mix(accent,.21+saved*.69,commit);
     scatter=mix(scatter,.017,commit);
   }
   whiteStrand=mergeWeight*step(.8,v);
   float sweep=1.-smoothstep(.0,.235,abs(plane.x-frontX));
   gleam*=1.+sweep*(1.15+.62*gateWeight)*(1.-commit);
   if(!thread)plane+=vec2(sin(h*37.),cos(u*56.))*(.004+scatter*spark*spark);
   float size=portrait?min(.231,aspect*.516):min(.57,aspect*.29);
   plane*=vec2(size/aspect,size);
   center=portrait?vec2(0.,.50):vec2(.46,0.);
   center*=1.-smoothstep(.0,.84,abs(d));
   center.y+=d*(portrait?.72:.90);

 }
 if(!dust){
   float z=1.+depth+1.45*d;
   focal=1./max(.19,z);
   haze=smoothstep(.15,.55,z)*(1.-smoothstep(.34,1.,faraway))*(1.-smoothstep(.52,.9,near));
   plane*=focal;
 }
 vec2 screen=plane+center+mouse*(.022+depth*.23);
 vec2 ax=vec2(aspect,1.);
 float focus=0.,ring=0.;
 if(power>.001||age<3.6){
 vec2 rel=(screen-mouse)*ax;
 float radius=length(rel);
 focus=power*exp(-radius*radius*14.);
 vec2 ripple=(screen-hit)*ax;
 float rr=length(ripple);
 float front=rr-age*.67;
 ring=exp(-front*front*85.-age*2.3);
 screen+=((rel*1.1+vec2(-rel.y,rel.x)*.34)*focus+normalize(ripple+vec2(.0001))*.13*ring)/ax;
 }
 float guard=1.-smoothstep(.72,.975,abs(screen.y));
 if(stage==0.){
   vec2 zone=vec2(screen.x,screen.y-.04)/(portrait?vec2(.87,.285):vec2(.48,.385));
   guard*=mix(.045,1.,smoothstep(.91,1.33,length(zone)));
 }else if(!dust){
   guard*=portrait?smoothstep(.12,.29,screen.y):smoothstep(-.085,.15,screen.x);
 }
 haze*=mix(guard,.42,smoothstep(.3,.72,abs(d)));
 float tintBand=smoothstep(.57,1.,accent);
 vec3 tint=mix(vec3(.94,.94,1.),vec3(.55,.35,1.),tintBand*.88+.12);
 tint=mix(tint,vec3(.83,.64,1.),min(1.,focus+ring));
 float strength=(.13+.55*spark+.11*accent+.29*focus+.51*ring);
 if(thread)strength=(.105+.055*accent)*(1.+.65*smoothstep(1.,2.36,density));
 if(dust)strength=.58;
 if(stage>0.&&!thread)strength*=portrait?.48:.64;
 if(stage>0.){
   strength*=gleam;
   tint=mix(tint,vec3(.98,.98,1.),whiteStrand);
   if(thread)strength*=1.68;

 }
 if(a.w==3.&&stage==0.){
   float signal=1.-smoothstep(.0,.055,abs(u-fract(time*.19+stage*.22)));
   strength=.54+.46*signal;
   tint=mix(vec3(.73,.55,1.),vec3(1.),signal);
   spark+=1.75*signal;
   if(signal>.45)thread=false;
 }
 gl_Position=vec4(screen,0.,1.);
 float grain=px*(.97+1.40*spark+.42*focus)*focal;
 if(!dust&&a.w==0.){
   float detail=smoothstep(1.,2.4,density);
   float blur=smoothstep(.22,.62,abs(depth+.08))*detail;
   float halo=smoothstep(.92,1.,spark)*detail;
   float scale=pow(density,-.28)*(1.+blur*.36+halo*.28);
   float area=clamp(grain,1.,8.)/clamp(grain*scale,1.,10.);
   strength*=area*area/density*(1.+.21*detail+.24*halo);
   grain*=scale;
 }
 gl_PointSize=clamp(grain,1.,10.);
 light=vec4(tint,strength*haze);
 point=thread?0.:1.;
}
