// Offline, deterministic finish library. No plan data or network access.
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const dir = fileURLToPath(new URL("../public/architecture/finishes/", import.meta.url))
await mkdir(dir, {recursive:true})
let seed = 389
const random = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
const field = Float32Array.from({length:256*256},()=>random()*2-1)
const fade = t => t*t*(3-2*t)
const mix = (a,b,t) => a+(b-a)*t
function noise(u,v,n,m=n) {
  const x = (u-Math.floor(u))*n, y = (v-Math.floor(v))*m
  const i = Math.floor(x), j = Math.floor(y)
  const a = j*256, b = ((j+1)%m)*256, k = (i+1)%n
  return mix(mix(field[a+i],field[a+k],fade(x-i)),
             mix(field[b+i],field[b+k],fade(x-i)),fade(y-j))
}
const dist = t => Math.abs(t-Math.round(t))
const tau = 2*Math.PI
const grain = (u,v) => noise(u,v,4)*.48+noise(u,v,11)*.28+noise(u,v,32)*.16+noise(u,v,87)*.08

function finish(key,u,v) {
  const cloud = grain(u,v)
  const speck = random()-.5
  const fine = noise(u,v,128)
  let rgb = [240,236,228], tone = 0, relief = 128
  if (key==="wood") {
    const row = Math.floor(v*6), offset = row*.381966
    const edge = Math.min(dist(v*6)/6,dist(u+offset))
    const w = v + noise(u,v,3,14)*.009 + noise(u,v,7,38)*.002
    const fibres = noise(u,w,6,255)
    const ring = Math.cos(tau*(w*85+noise(u,v,3,19)*1.4))
    rgb = [184,137,94]
    tone = 12*field[row]+fibres*12+ring*4+speck*10+noise(u,w,4,64)*9
    relief += fibres*9+ring*5
    if (edge<.0017) { tone-=52; relief-=54 }
    else if(edge<.003) tone+=12
  } else if (key==="marble") {
    const vein = Math.abs(Math.sin(tau*(u+v+cloud*.43+noise(u,v,3)*.26+fine*.003)))
    const dark = 40*Math.exp(-vein*85)+19*Math.exp(-vein*11)
    rgb = [239,235,226]
    tone = cloud*19 + fine*2 + speck*4 - dark
    relief -= dark*.16
  } else if (key==="lift_steel") {
    rgb = [177,184,187]
    tone = 23*Math.sin(tau*u)+12*Math.sin(tau*3*u)+noise(u,v,2,250)*12+speck*5
    relief += noise(u,v,3,250)*14
  } else if (key==="wall_interior") {
    tone = cloud*7+fine*1.7+speck*6
    relief += fine*4+speck*23
  } else if (key==="stone_stair") {
    rgb = [83,84,82]
    tone = cloud*12+speck*22+fine*8+(random()>.984?47:0)
    relief += speck*18
  } else if (key==="terrazzo") {
    rgb = [224,219,207]
    const chip = noise(u,v,164)
    tone = cloud*10+speck*6+(chip>.44 ? -33-chip*28 : chip<-.49 ? 23 : 0)
    relief += chip*5
  } else {
    const stone = key==="wall_exterior"
    const rows = stone ? 4 : 2
    const band = Math.floor(v*rows)
    const col = Math.floor(u*2)
    const seam = Math.min(dist(u*2)/2,dist(v*rows)/rows)
    rgb = stone ? [220,206,183] : [210,203,190]
    const strata = noise(u,v+cloud*.08,8,160)
    tone = cloud*15+strata*5+speck*10+field[band*2+col]*7
    relief += strata*8+speck*15
    if (seam<.002) { tone-=42; relief-=56 }
    else if (seam<.004) { tone+=11; relief+=18 }
  }
  return [...rgb.map(c=>c+tone),relief]
}

for (const name of ["wood","marble","lift_steel","wall_interior","stone_stair","terrazzo","wall_exterior","roof_tile"]) {
  const size = ["marble","wood","wall_exterior","terrazzo"].includes(name) ? 1024 : 512
  const color = new Uint8ClampedArray(size*size*3), bump = new Uint8ClampedArray(size*size)
  for (let i=0;i<bump.length;i++) {
    const [r,g,b,h] = finish(name,(i%size+.5)/size,(Math.floor(i/size)+.5)/size)
    color[i*3]=r; color[i*3+1]=g; color[i*3+2]=b; bump[i]=h
  }
  await Promise.all([[color,3,"color"],[bump,1,"height"]].map(([data,channels,kind]) =>
    sharp(Buffer.from(data.buffer),{raw:{width:size,height:size,channels}})
      .webp({quality:kind==="color"?88:82}).toFile(`${dir}${name}-${kind}.webp`)))
}
