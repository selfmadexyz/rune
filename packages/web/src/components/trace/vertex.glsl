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
 float fabric=0.;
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
   if(paper<.5 && h>.22){
     plane.x=2.1*u-1.05;
     plane.y=sign(v-.5)*(.972+.030*sin(11.*u+t+v)+.046*(fract(v*2.)-.5));
     depth=0.;
     haze=.37;
     focal=.8;
   }
 }else if(stage==0.){
   float w=v<.67?v/.67:(v-.67)/.33;
   float fold=sin(u*10.+w*3.+t*1.1);
   float ridge=1.-abs(2.*w-1.-.59*fold);
   float hem=smoothstep(.86,1.,abs(2.*w-1.));
   float lift=sin(3.14159*w);
   if(v<.67){
     float bend=clamp((u-.34)/.36,0.,1.)*3.14159;
     float radius=.51-.34*w+.056*lift*fold;
     plane=vec2(.34+radius*sin(bend),.49+radius*cos(bend));
     plane.x+=min(u-.34,0.)*4.75-max(u-.70,0.)*3.8;
     plane.y+=.104*fold*lift+.052*sin(10.*u+t);
     if(u<.10){
       plane.x=-.8+(.075*fold+.23*w)*(1.-10.*u);
       plane.y=mix(.09,plane.y,10.*u);
     }
   }else{
     float pleat=sin(6.3*u-1.4*t+3.4*w);
     plane=vec2(-.8+1.16*u+w*(.54+.12*u),-.07-.93*u+.145*pleat*lift);
     ridge=1.-abs(2.*w-1.-.57*pleat);
   }
   depth=.046*lift*cos(12.*u+t+w*4.);
   float fray=(1.-smoothstep(.0,.125,u))+.2;
   if(!thread)plane+=vec2(cos(37.*h),sin(51.*h))*(.001+.061*spark*spark*fray+.39*near);
   accent=.54+.45*sin(6.*u+4.*w-1.6*t);
   float silk=.48+1.18*smoothstep(.43,1.,ridge)+1.2*hem;
   gleam=(thread?.58:.57)*silk*(portrait?.62:1.46);
   fabric=1.;
   plane=turn(-.21*near)*plane;
   float size=portrait?min(.274,aspect*.625):min(.57,aspect*.29);
   plane*=vec2(1.38*size/aspect,1.18*size);
   center=portrait?vec2(0.,.394):vec2(.46,0.);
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
     float seal=smoothstep(-.6,.38,x);
     float phase=3.8*x+1.8*f-t*1.3+lane*.5;
     float width=mix(.26,.061,seal);
     float curl=sin(phase);
     float wave=lane*(.47*(1.-seal)+.048)+width*(f+.58*curl);
     plane=vec2(1.48*x,wave+.12*sin(5.*x-t)*(1.-seal));
     depth=.075*cos(phase)*(1.-seal);
     scatter=.021;
     accent=lane>0.?.92:.28;
     gleam=(thread?.91:.85)*(1.-.69*seal)*(.8+.84*abs(curl));
     fabric=1.-verify;
   }
   if(stage>1.&&stage<3.){
     float q=fract(v*2.);
     vec2 gate;
     float z,ink,glint;
     if(paper>.5){
       float sheet=3.-shelf;
       float active=1.-step(.5,abs(sheet-1.));
       float warp=sin(3.6*x+row*1.9+t)*cos(row*2.-t);
       gate=vec2(.74*(x+row),.254*(3.-2.*sheet)+.141*(x-row)+.112*warp*(1.-active));
       if(thread && active>.5){
         float angle=floor(u*6.)*tau/6.;
         vec2 corner=mix(vec2(cos(angle),sin(angle)),vec2(cos(angle+tau/6.),sin(angle+tau/6.)),fract(u*6.));
         gate=vec2(0.,.254)+corner*vec2(1.09,.225)*(.3+.70*fract(v*4.));
       }
       z=0.;
       ink=active;
       float edge=step(.987,max(abs(x),abs(row)));
       glint=(thread?1.54:1.05)*(.72+1.53*active+1.18*edge+.84*warp*warp);
       fabric+=gateWeight;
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
       ink=.53+.39*cos(cell*.8+1.6*t+xx);
       glint=(thread?2.22:.58)+.78*step(.88,edge);
     }else{
       float r=(q-.36)/.32-1.;
       float lock=smoothstep(-.7,.12,x);
       float curl=sin(5.*x+1.4*r-1.8*t+lane*.61);
       float neck=.10+.90*smoothstep(.03,.84,abs(x));
       gate=vec2(x*1.55,neck*(lane*(.37-.23*lock)+r*mix(.23,.009,lock)+(1.-lock)*.13*curl));
       if(!thread)gate.x=mix(gate.x,floor(gate.x*16.+.5)/16.,lock*.985);
       z=.044*r*(1.-lock);
       ink=.91-.24*lock+.15*curl;
       glint=(.14+.76*smoothstep(.08,.82,abs(x)))*(thread?1.35:1.-.79*lock);
     }
     plane=mix(plane,gate,verify);
     depth=mix(depth,z,verify);
     accent=mix(accent,ink,verify);
     gleam=mix(gleam,glint,verify);
     scatter=mix(scatter,paper>.5?.001:.012,verify);
   }
   if(stage>2.&&stage<4.){
     float inlet=1.-smoothstep(-.36,.16,x);
     float helix=sin(8.*x-2.*t+3.*v);
     vec2 fork=vec2(1.5*x,(lane*.18+f*.115)*inlet+.11*helix+.042*f);
     float filament=.6+.48*abs(helix);
     if(v>.8){
       float arc=u*tau;
       float width=.59+(v-.9)*.81;
       fork=vec2(.24+width*cos(arc),width*1.22*sin(arc));
       fork.x+=.14*fork.y;
       filament=.95+1.7*smoothstep(.78,1.,cos(arc+t*2.));
     }
     plane=mix(plane,fork,joinAuthor);
     depth=mix(depth,.048*cos(8.*x-2.*t+3.*v),joinAuthor);
     gleam=mix(gleam,filament*(thread?1.05:.61),joinAuthor);
     accent=mix(accent,.81+.18*helix,joinAuthor);
     scatter=mix(scatter,.024,joinAuthor);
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
   if(!thread)plane+=vec2(sin(h*37.),cos(u*56.))*(.0015+scatter*spark*spark);
   float size=portrait?min(.274,aspect*.625):min(.57,aspect*.29);
   plane*=vec2(size/aspect,size);
   center=portrait?vec2(0.,.445):vec2(.46,0.);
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
 float guard=dust?1.:1.-smoothstep(.78,.97,abs(screen.y));
 if(!dust){
   guard*=portrait?smoothstep(.046,.18,screen.y):smoothstep(-.085,.15,screen.x);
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
 if(!thread && fabric>.0){
   grain=mix(grain,px*(1.15+.46*spark)*focal,fabric);
   strength*=1.+.42*fabric;
 }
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
