// PROTOTYPE, throwaway (#1630): finds category sets that stay furthest apart for all three kinds of sight.
const S=[[[1,0,0],[0,1,0],[0,0,1]],[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.01182,0.04294,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]];
const lab=([r,g,b])=>{const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]};
const lin=(L,C,h)=>{const a=C*Math.cos(h*Math.PI/180),b=C*Math.sin(h*Math.PI/180);const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;return[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]};
const slots={violet:[285,300],teal:[195,215],pink:[340,355],brown:[50,65],plum:[320,330],slate:[255,265]};
const order=['violet','teal','pink','brown','plum','slate','lilac','petrol'];slots.lilac=[300,315];slots.petrol=[205,225];
const chroma={violet:[.15,.19,.23],teal:[.07,.09,.11],pink:[.15,.19,.23],brown:[.05,.07,.09],plum:[.09,.13,.17],slate:[.02,.035],lilac:[.07,.1,.13],petrol:[.05,.07]};
const d=(a,b)=>Math.min(...a.p.map((x,i)=>Math.hypot(x[0]-b.p[i][0],x[1]-b.p[i][1],x[2]-b.p[i][2])));
const [theme]=process.argv.slice(2);const bg=theme==='light'?1:.0091;const stop=Date.now()+8000;
const cands=order.map(name=>{const c=[];for(let L=.34;L<=.92;L+=.02)for(const h of slots[name])for(const C of chroma[name]){const r=lin(L,C,h);if(r.some(x=>x<0||x>1))continue;const y=.2126*r[0]+.7152*r[1]+.0722*r[2];if((Math.max(y,bg)+.05)/(Math.min(y,bg)+.05)<3)continue;c.push({L,C,h,p:S.map(m=>lab(m.map(w=>Math.min(1,Math.max(0,w[0]*r[0]+w[1]*r[1]+w[2]*r[2])))))})}return c});
for(const n of [5,6,7,8]){let best={s:0};const end=Date.now()+2000;while(Date.now()<end){const set=cands.slice(0,n).map(c=>c[Math.random()*c.length|0]);for(let k=0;k<6;k++)for(let i=0;i<n;i++){let bs=-1,bc;for(const x of cands[i]){let m=9;for(let j=0;j<n;j++)if(j!==i)m=Math.min(m,d(x,set[j]));if(m>bs){bs=m;bc=x}}set[i]=bc}
let s=9;set.forEach((a,i)=>set.slice(0,i).forEach(b=>s=Math.min(s,d(a,b))));if(s>best.s)best={s,set}}
console.log(theme,n,(best.s*100).toFixed(1),best.set.map((x,i)=>`${order[i]} ${x.L.toFixed(2)} ${x.C} ${x.h}`).join(' | '))}
