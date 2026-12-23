// Run from the repository root with frontend dependencies installed.
const sharp = require('../../../frontend/node_modules/sharp')
const fs = require('node:fs')
process.chdir(__dirname)
const models = fs.readdirSync('models').filter(n=>n.endsWith('.glb')).sort()
const titles = ['Upholstered king','Three-seat sofa','Fluted oak table','Curved dining chair','Chrome mixer','Ceramic basin','Wall-hung toilet','Lined curtains','Rubber tree','Oak drawer cabinet']
async function sheet(name, ids, cols, size, top=false) {
  const images=[]
  const rows=Math.ceil(ids.length/cols)
  for(const [index,id] of ids.entries()){
    const left=(index%cols)*(size+12)+12,y=Math.floor(index/cols)*(size+60)+12
    const model=models[id-1].slice(0,-4)
    const input=await sharp(`preview/${model}${top?'-top':''}.png`).resize(size,size).png().toBuffer()
    images.push({input,left,top:y})
    const label=`<svg width="${size}" height="45" xmlns="http://www.w3.org/2000/svg"><text x="4" y="29" font-size="19" font-family="DejaVu Sans" fill="#26483c">${model.slice(0,2)}  /  ${titles[id-1]}</text></svg>`
    images.push({input:Buffer.from(label),left,top:y+size})
  }
  await sharp({create:{width:cols*(size+12)+12,height:rows*(size+60)+12,channels:3,background:'#faf8f3'}})
    .composite(images).jpeg({quality:94}).toFile(name+'.jpg')
}
Promise.all([sheet('collection',[1,2,3,4,5,6,7,8,9,10],2,490),sheet('overhead',[1,2,3,4,6,7],3,390,true)])
