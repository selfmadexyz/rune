precision mediump float;
varying vec4 light;
varying float point;
void main(){
 float alpha=light.a;
 if(point>.5){
   vec2 p=gl_PointCoord*2.-1.;
   alpha*=1.-smoothstep(.1,1.,dot(p,p));
 }
 gl_FragColor=vec4(light.rgb,alpha);
}
