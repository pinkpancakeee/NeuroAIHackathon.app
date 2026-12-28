// Which layers of the live AI matter most? Run with: node brain-map.js  -> livemap.json
const B=require('./brain.js'),fs=require('fs');const meta=JSON.parse(fs.readFileSync('model.json'));const buf=fs.readFileSync('model.bin');
B.load(meta,buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length));
let s=1;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
const pick=(layers,frac)=>{const o=[];for(const l of layers)for(let i=0;i<512;i++)if(rnd()<frac)o.push([l,i]);return o};
B.setDamage([],[]);const base=B.score();const out={healthy:base,byLayer:[],dose:[]};
for(let l=0;l<8;l++){const v=[];for(let k=0;k<5;k++){B.setDamage(pick([l],.5),[]);v.push(B.score())}out.byLayer.push(v)}
for(const f of[.05,.1,.2,.3,.5]){const v=[];for(let k=0;k<5;k++){B.setDamage(pick([0,1,2,3,4,5,6,7],f),[]);v.push(B.score())}out.dose.push([f,v])}
const m=a=>a.reduce((x,y)=>x+y)/a.length;console.log('healthy',base.toFixed(3));out.byLayer.forEach((v,l)=>console.log('layer',l+1,m(v).toFixed(3),Math.min(...v).toFixed(2),Math.max(...v).toFixed(2)));out.dose.forEach(([f,v])=>console.log('dose',f,m(v).toFixed(3),Math.min(...v).toFixed(2),Math.max(...v).toFixed(2)));
fs.writeFileSync('livemap.json',JSON.stringify(out));
