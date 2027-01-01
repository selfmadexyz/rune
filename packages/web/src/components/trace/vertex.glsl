precision highp float;
attribute vec4 a;
uniform vec2 mouse,hit;
uniform float paper,density,time,aspect,px,stage,dist,power,age;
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
   if(!portrait && paper<.5 && h>.28){
     plane.x=2.1*u-1.05;
     plane.y=sign(v-.5)*(.955+.042*sin(11.*u+t+v)+.10*(fract(v*2.)-.5));
     depth=0.;
     haze=.6;
     focal=.8;
   }
 }else if(stage==0.){
   float w=v<.67?v/.67:(v-.67)/.33;
   float fold=sin(u*12.+w*3.+t*1.6);
   float lift=sin(3.14159*w);
   if(v<.67){
     float bend=clamp((u-.34)/.36,0.,1.)*3.14159;
     float radius=.49-.29*w+.086*lift*fold;
     plane=vec2(.34+radius*sin(bend),.49+radius*cos(bend));
     plane.x+=min(u-.34,0.)*4.75-max(u-.70,0.)*3.8;
     plane.y+=.10*fold*lift+.04*sin(10.*u+t);
     if(u<.10){
       plane.x=-.8+(.055*fold+.18*w)*(1.-10.*u);
       plane.y=mix(.09,plane.y,10.*u);
     }
   }else{
     plane=vec2(-.8+1.30*u+.57*w,-.08-.90*u+.16*fold*lift);
   }
   depth=.046*lift*cos(12.*u+t+w*4.);
   float fray=(1.-smoothstep(.0,.125,u))+.2;
   if(!thread)plane+=vec2(cos(37.*h),sin(51.*h))*(.004+.12*spark*spark*fray+.35*near);
   accent=.48+.51*sin(8.*u+4.*w-1.6*t);
   gleam=(thread?.87:.42)*(.55+.55*abs(fold))*(portrait?.72:1.55);
   gleam*=1.+.62*smoothstep(.64,.74,v);
   plane=turn(-.21*near)*plane;
   float size=portrait?min(.231,aspect*.516):min(.57,aspect*.29);
   plane*=vec2(1.24*size/aspect,1.14*size);
   center=portrait?vec2(0.,.44):vec2(.46,0.);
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
     if(paper>.5){
       float sheet=3.-shelf;
       float active=1.-step(.5,abs(sheet-1.));
       float warp=sin(4.*x+row*2.+t)*cos(row*2.-t);
       gate=vec2(.74*(x+row),.22*(3.-2.*sheet)+.16*(x-row)+.055*warp*(1.-active));
       if(thread && active>.5){
         float angle=floor(u*6.)*tau/6.;
         vec2 corner=mix(vec2(cos(angle),sin(angle)),vec2(cos(angle+tau/6.),sin(angle+tau/6.)),fract(u*6.));
         gate=vec2(0.,.22)+corner*vec2(1.09,.255)*(.3+.70*fract(v*4.));
       }
       z=0.;
       ink=active;
       glint=(thread?.92:.72)*(1.+1.48*active+.66*step(.96,max(abs(x),abs(row))));
     }else if(q<.36){
       float band=q/.36*6.;
       float cell=min(5.,floor(band));
       float edge=fract(band);
       float radius=.98-.087*cell+.023*edge;
       float side=abs(x);
       float xx=clamp(x*1.5,-1.,1.);
       float yy=1.-.5*abs(xx)-1.5*max(0.,side-.666667);
       float shift=.147*(cell-2.5)+.018*sin(1.8*t+cell*.76);
       gate=vec2(xx*.55*radius+shift,lane*yy*radius);
       z=.018*(cell-2.5);
       ink=.49+.46*cos(cell*.8+1.6*t+xx);
       glint=(thread?2.05:.39)+.60*step(.88,edge);
     }else{
       float r=(q-.36)/.32-1.;
       float lock=smoothstep(-.7,.12,x);
       float curl=sin(5.*x+1.4*r-1.8*t+lane*.61);
       float neck=.10+.90*smoothstep(.03,.78,abs(x));
       gate=vec2(x*1.55,neck*(lane*(.37-.23*lock)+r*mix(.18,.014,lock)+(1.-lock)*.13*curl));
       if(!thread)gate.x=mix(gate.x,floor(gate.x*16.+.5)/16.,lock*.93);
       z=.044*r*(1.-lock);
       ink=.91-.24*lock+.15*curl;
       glint=(.12+.40*smoothstep(.08,.82,abs(x)))*(thread?1.4:1.-.73*lock);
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
 float guard=dust?1.:1.-smoothstep(.72,.975,abs(screen.y));
 if(!dust){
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
 if(!dust){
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
 if(paper>.5){
   tint=mix(vec3(.065,.055,.10),vec3(.31,.015,.71),tintBand);
   strength*=dust?.20:1.32;
 }
 light=vec4(tint,strength*haze);
 point=thread?0.:1.;
}
