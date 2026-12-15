# Re-Shape

Floorplan geometry engine by John Kotrolos: it reads the walls, the openings and the rooms from a floor plan picture.
It is the engine behind **Auto-Shape** in Device Floorplan's Floorplan Editor.

- `reader.js`: the engine (plain JavaScript, no dependencies). Its name and version are in `RESHAPE` at the top.
- `openings.js` (1.2.0): the doors, windows and open floor of a plan, from the reading and the room shapes:
  between two rooms (`wlBorders`: door, open floor or wall), on the house's outline (`wlGaps`), every doorway closed
  in the walls (`wlDoorways`), the outside sides of each room (`wlOutside`, which also tells outdoor spaces apart),
  and the gap at a point (`wlGapAt`). Each line sits in the middle of its wall.
  1.2.0: which way a door opens (`wlSwing`), read from the leaf and the arc drawn in the picture (Wall Lab's method).
- `normalize.js` (1.3.0): the walls as clean pieces (`wlNormalize`): straight centre lines with their own thickness,
  joined exactly at junctions, mitred corners at any angle, and what is not a wall taken out (furniture, plants, door
  swings, symbols in the wall colour). The wall thickness is measured from the plan's long straight walls.
  `wlKeepWalls` makes what a plan keeps for the light; `wlPiecesMask` draws the pieces at any size.
- Licence: **Apache License 2.0** (`LICENSE`), with the credit in `NOTICE`. The rest of Device Floorplan is MIT.

## How to credit
If you use Re-Shape, or parts of it, keep `LICENSE` and `NOTICE` with your copy, keep the copyright lines at the top
of the files, and mark the files you changed. A line such as "Uses Re-Shape by John Kotrolos (Apache-2.0)" in your
README is welcome.
