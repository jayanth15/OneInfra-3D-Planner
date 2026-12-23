# Studio 10 · review set

Original furniture and fittings for design review. These standalone models do
not replace the live library. Open `Studio10.blend` for the collection or import
individual files from `models/`. Each GLB uses metres, Y up, +Z front, and an
origin at the horizontal centre of the installation footprint. For the mixer,
the origin is the tap hole. For the WC the origin is at floor level; align the
rear edge to the wall. The cabinet, basin and mixer are independent pieces.

| Model | Triangles | Material batches |
| --- | ---: | ---: |
| 01 King | 123,812 | 6 |
| 02 Sofa | 70,700 | 6 |
| 03 Round table | 12,288 | 2 |
| 04 Dining chair | 16,672 | 3 |
| 05 Gooseneck | 14,928 | 3 |
| 06 Vessel | 6,064 | 3 |
| 07 Wall WC | 7,724 | 3 |
| 08 Drapery | 69,024 | 3 |
| 09 Rubber tree | 32,532 | 7 |
| 10 Base cabinet | 9,008 | 5 |

The preview renderer reimports the GLBs, adds studio lighting and a neutral
floor, and frames each piece independently. Images are not to a shared scale.
The angled and top images show the same geometry. Metal reflections depend
on the environment in the final viewer.

Rebuild from the repository root with Blender 5.3 and frontend dependencies
installed. Save hand edits separately: these commands regenerate the outputs.

```sh
blender -b --factory-startup --python-exit-code 1 --python assets/architecture/studio10/build.py
blender -b --factory-startup --python-exit-code 1 --python assets/architecture/studio10/review.py
node assets/architecture/studio10/sheets.cjs
```
