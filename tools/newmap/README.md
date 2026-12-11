How the new map (?map=new) is built from James's sculpt.

Now (2026-12-10): build_set.py, from James's joined set (Terrain_game_ready/Terrain_sculpt_v4_light.blend, the object "Set - collision": the ground and the
fort as one closed mesh with its vertex paint). Save that object into a .blend of its own, then:
  Blender -b --factory-startup -P build_set.py -- SET.blend ffa-newmap/models OUT FORT.blend
(FORT.blend: a .blend holding James's four fort pieces. The set's points on them are marked as fort, which the game speckles more than the ground.)
It writes Newmap.glb (the set as drawn, and the sea), Newmap_col.glb (the same set with its stairs as ramps, the sea, and the bounds, shallows floor and
edge ledge, taken from the Newmap_col.glb already in models) and Newmap_sun.png (the sun grid). Copy the three into models.
The ramps' places are in FLIGHTS at the top of the script: move them if the stairs move.

The first test (2026-12-08, the sculpt's v3, with trees and the old fort) used the other scripts here, kept as a record:

These are the working scripts from the 2026-12-08 test run, kept as a record. The folder paths are placeholders (/PATH/TO/...)
(W in assemble.py, the path in terrain.py, keepset.py and go.sh): set those before running them again.

Order, run on a copy of the sculpt file saved as work.blend:
1. ana.py: reads the sculpt
2. vols.py, terrain.py: cuts the fort, room and tunnel out of the ground, and reduces it
3. trim.py: drops what nobody can see
4. uv.py (needs xatlas), bake2.py: unwraps it and bakes the paint into one 4096 texture (saved as t4096.jpg)
5. keepset.py: Fort_set.glb, the current fort without its landscape
6. assemble.py: the courtyard, tunnel, trees, bounds, shadows and the final files. go.sh runs this one and copies the results in

fuzz.js (random walkers) and drive.js (vehicle trips, ramming the edges) are pasted into the running game's page to test it.

Reworked sculpt (2026-12-11): James's single sculpt mesh ("Set - render", ~105k tris) was decimated to ~60k first (flat areas merged at 1 degree,
then collapse with sharp edges and paint borders protected), a few cracks repaired by cutting out and refilling the faces round them, and the
result fed to build_set.py as "Set - collision". build_set.py now skips its welding pass for a closed set (it could pinch one), falls back to the
exact boolean if the manifold one fails, and always exports the Paint layer.
