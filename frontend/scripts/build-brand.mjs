// Regenerates the temporary OneInfra app icons and social preview.
import { readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const root = new URL("../", import.meta.url)
const mark = await readFile(new URL("public/brand/oneinfra-mark.svg", root))
for (const [file, size] of [["public/brand/oneinfra-apple.png", 180], ["public/brand/oneinfra-192.png", 192], ["public/brand/oneinfra-512.png", 512], ["app/icon.png", 512]]) {
  await sharp(mark).resize(size, size).png().toFile(fileURLToPath(new URL(file, root)))
}
// ICO can carry a PNG directly; no legacy bitmap encoding is required.
const png = await sharp(mark).resize(256, 256).png().toBuffer()
const ico = Buffer.alloc(22 + png.length)
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4)
ico[6] = 0; ico[7] = 0; ico[8] = 0; ico[9] = 0
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12)
ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18)
png.copy(ico, 22)
await writeFile(fileURLToPath(new URL("app/favicon.ico", root)), ico)

const social = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#173f36"/>
  <g opacity=".13" stroke="#f3ead8"><path d="M0 126H1200M0 252H1200M0 378H1200M0 504H1200M150 0V630M300 0V630M450 0V630M600 0V630M750 0V630M900 0V630M1050 0V630"/></g>
  <image href="data:image/svg+xml;base64,${mark.toString("base64")}" x="88" y="150" width="220" height="220"/>
  <text x="350" y="309" fill="#f3ead8" font-family="Georgia,serif" font-size="116" font-weight="700">OneInfra</text>
  <text x="356" y="381" fill="#d5ab67" font-family="Arial,sans-serif" font-size="29" letter-spacing="8">ARCHITECTURE STUDIO</text>
  <text x="356" y="441" fill="#f3ead8" fill-opacity=".72" font-family="Arial,sans-serif" font-size="27">Architect's drawings. Explored in 3D.</text>
</svg>`
await sharp(Buffer.from(social)).png().toFile(fileURLToPath(new URL("public/brand/oneinfra-og.png", root)))
