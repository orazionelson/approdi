// Shader del terreno: dipinge il paesaggio pixel per pixel a partire dai dati delle caselle.
// Canali della texture: R = tipo di terreno, G = nebbia (0 inesplorato, 128 visto, 255 sorvegliato), B = pescosità.
export const TERRAIN_VS = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

export const TERRAIN_FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uTiles;uniform vec2 uCam;uniform float uZoom;uniform vec2 uRes;uniform float uPR;uniform float uTime;uniform vec2 uMap;uniform int uSeed;
out vec4 o;
const float HX=32.,S3=1.7320508;
float h21(vec2 p){uvec2 q=uvec2(ivec2(p)+8192);uint h=(q.x*1597334677u)^(q.y*3812015801u)^(uint(uSeed)*2654435761u);
  h^=h>>15;h*=2246822519u;h^=h>>13;h*=3266489917u;h^=h>>16;return float(h)*2.3283064e-10;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p,int n){float s=0.,a=.5,t=0.;for(int i=0;i<6;i++){if(i>=n)break;s+=a*vn(p);t+=a;p=p*2.03+vec2(17.1,9.2);a*=.5;}return s/t;}
ivec2 hexAt(vec2 w){vec2 d=w-vec2(HX*S3*.5,HX);float q=(S3/3.*d.x-d.y/3.)/HX,r=(2./3.*d.y)/HX,s=-q-r;
  float rq=floor(q+.5),rr=floor(r+.5),rs=floor(s+.5);float dq=abs(rq-q),dr=abs(rr-r),ds=abs(rs-s);
  if(dq>dr&&dq>ds)rq=-rr-rs;else if(dr>ds)rr=-rq-rs;int ri=int(rr);return ivec2(int(rq)+(ri-(ri&1))/2,ri);}
vec2 hexC(ivec2 h){return vec2(HX*S3*(float(h.x)+.5*float(h.y&1))+HX*S3*.5,HX*1.5*float(h.y)+HX);}
vec4 tileAt(ivec2 h){if(h.x<0||h.y<0||h.x>=int(uMap.x)||h.y>=int(uMap.y))return vec4(0.,.5,0.,1.);return texelFetch(uTiles,h,0);}
int tidOf(vec4 t){return int(t.r*255.+.5);}
float ridge(vec2 w){return 1.-abs(fbm(w/34.,4)*2.-1.);}
float height(vec2 w,int id){
  if(id<=1)return 0.;
  if(id==2)return fbm(w/34.,3)*7.;
  if(id==3)return fbm(w/26.,3)*9.;
  if(id==4){float c=vn(w/5.2);return fbm(w/30.,2)*6.+pow(c,1.4)*10.+vn(w/3.1+7.)*3.;}
  if(id==5)return fbm(w/20.,3)*3.;
  if(id==9){float d=sin(w.x/9.+fbm(w/30.,3)*6.)*.5+.5;return d*9.+fbm(w/14.,3)*3.;}
  if(id==6)return pow(vn(w/24.),1.5)*26.+fbm(w/12.,3)*6.;
  if(id==7){float r=ridge(w);return r*r*38.+fbm(w/60.,3)*30.;}
  return 2.;
}
void main(){
  vec2 sp=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uPR;
  vec2 w=sp/uZoom+uCam;
  vec2 wp=w+(vec2(fbm(w/45.,3),fbm(w/45.+vec2(31.7,11.3),3))-.5)*HX*1.15+(vec2(fbm(w/16.,2),fbm(w/16.+vec2(5.2,9.1),2))-.5)*HX*.75+(vec2(vn(w/6.),vn(w/6.+vec2(3.3,1.7)))-.5)*HX*.18;
  vec4 T0=tileAt(hexAt(wp));int id=tidOf(T0);
  float L=0.;for(int i=0;i<6;i++){float a=float(i)*1.0472+.5;L+=tidOf(tileAt(hexAt(wp+HX*.38*vec2(cos(a),sin(a)))))>=2?1.:0.;}L/=6.;
  float tt=uTime;vec3 col;
  float H=height(w,id),e=1.2;
  vec3 n=normalize(vec3(-(height(w+vec2(e,0.),id)-H)/e,-(height(w+vec2(0.,e),id)-H)/e,1.6));
  float dif=clamp(dot(n,normalize(vec3(-.55,-.75,.9))),0.,1.),sh=.5+.7*dif;
  if(id<2){
    float shallow=(id==1?.45:0.)+L*.55;
    col=mix(vec3(.06,.19,.29),vec3(.13,.38,.48),clamp(shallow+fbm(w/90.,3)*.25,0.,1.));
    col=mix(col,vec3(.25,.56,.58),smoothstep(.45,.95,shallow)*.6);
    float wv=fbm(w/26.+vec2(tt*.25,tt*.15),3)-fbm(w/17.-vec2(tt*.18,-tt*.22),3);
    col+=wv*.09;
    float gl1=sin(dot(w,vec2(.11,.07))+fbm(w/40.,2)*9.+tt*1.3);
    col+=smoothstep(.85,1.,gl1)*.035*(1.-L)*vec3(.8,.9,1.);
    float foam=smoothstep(.15,.6,L)*(.55+.45*sin(tt*1.6+L*14.+fbm(w/10.,2)*8.));
    col=mix(col,vec3(.86,.93,.95),foam*.3*smoothstep(.35,.75,fbm(w/7.+tt*.2,2)));
  }else{
    if(id==2){col=mix(vec3(.43,.58,.25),vec3(.6,.68,.32),fbm(w/22.,3));col*=.9+.2*vn(w*vec2(.9,.25));}
    else if(id==3){col=mix(vec3(.6,.55,.33),vec3(.72,.63,.4),fbm(w/18.,3));col=mix(col,vec3(.5,.36,.45),smoothstep(.72,.9,vn(w/2.6))*.5);}
    else if(id==4){float c=vn(w/5.2);col=mix(vec3(.12,.23,.1),vec3(.3,.47,.2),smoothstep(.25,.85,c));col=mix(col,vec3(.38,.5,.22),vn(w/40.)*.3);}
    else if(id==5){col=mix(vec3(.36,.45,.3),vec3(.45,.54,.36),fbm(w/16.,3));col=mix(col,vec3(.24,.37,.42),smoothstep(.55,.62,fbm(w/9.,3))*.85);}
    else if(id==6){col=mix(vec3(.5,.5,.28),vec3(.64,.61,.37),fbm(w/24.,3));col=mix(col,vec3(.42,.52,.25),vn(w/12.)*.4);}
    else if(id==7){float r=ridge(w);col=mix(vec3(.45,.42,.37),vec3(.62,.58,.5),fbm(w/14.,3));col=mix(col,vec3(.93,.94,.95),smoothstep(.86,.98,r*r*.7+fbm(w/70.,3)*.45));}
    else if(id==9){col=mix(vec3(.82,.68,.43),vec3(.93,.82,.58),fbm(w/22.,3));col=mix(col,vec3(.7,.55,.34),smoothstep(.62,.8,vn(w/5.))*.35);}
    else col=mix(vec3(.72,.64,.47),vec3(.82,.74,.56),vn(w/6.));
    col*=sh;
    float beach=(1.-smoothstep(.45,.85,L))*(id==7?.3:1.);
    col=mix(col,vec3(.84,.77,.56)*(.85+.25*dif),beach*.85);
  }
  float fg=T0.g;
  if(fg<.25){col=mix(vec3(.045,.07,.09),vec3(.11,.15,.18),fbm(w/70.+tt*.01,4));}
  else{
    if(fg<.75){float g=dot(col,vec3(.3,.59,.11));col=mix(col,vec3(g),.28)*.8+vec3(.01,.02,.035);}
    vec2 d=w-hexC(hexAt(w));float m=max(abs(d.x),max(abs(dot(d,vec2(.5,.866))),abs(dot(d,vec2(-.5,.866)))));
    col=mix(col,vec3(0.),(1.-smoothstep(0.,1.3/uZoom,HX*.866-m))*smoothstep(.55,1.,uZoom)*.14);
  }
  vec2 uv=sp/(uRes/uPR);col*=mix(.78,1.,smoothstep(1.15,.35,length(uv-.5)*1.25));
  col*=vec3(1.04,1.01,.96);o=vec4(pow(col,vec3(.92)),1.);
}`;
