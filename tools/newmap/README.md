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

Painted texture and trees (2026-12-11): James's game set ("Set - game render", UV map "Bake") is now drawn with his painted bake instead of its vertex paint:
  Blender -b --factory-startup -P build_set.py -- SET.blend ffa-newmap/models OUT FORT.blend --tex Terrain_game_ready/Set_game_baked_8192.png
(the texture goes in at 4096, JPEG; the paint's alpha still marks the fort for the speckle). His trees, the "Game Trees" collection (linked duplicates of
twelve models), saved in a .blend, then:
  Blender -b --factory-startup -P build_trees.py -- TREES.blend OUT
writes Newmap_trees.glb (each model's mesh once, every copy where he put it: the game draws each model as one instanced mesh) and Newmap_trees_col.glb
(the trees' own meshes as collision, which stops walking, bullets and sight alike; the palms have none for now).

Baked shadows (2026-12-11): the set's and the trees' shadows from the game's one sun, baked onto the set's UV map, and the sun grid made again with the trees:
  Blender -b -P bake_shadows.py -- SRC.blend OUT          (SRC: "Set - collision" and the "Game Trees" objects; Cycles on the GPU, ~1 minute at 4096)
then build_set.py with --shadow OUT/Set_shadow.png as well as --tex (it takes OUT/Newmap_sun.png too). The game multiplies the set's sunlight by it; the one
real-time shadow map is for characters and pickups only. If the sun's angle changes (LOOK_DEFAULT az/el), bake again.
(Later the same day: the bake is direct sunlight, baked with and without shadows and divided, because Blender's SHADOW bake came out grainy and wrong in the courtyard.
The speckle is off on the textured set: the painted texture is its surface. The bake also writes Newmap_sun_set.png, the grid without the trees, which lights the
trees themselves: in the grid with them they shaded themselves in blotches.)

James's GameSet.blend (2026-12-14): the terrain ("Game Terrain", Smooth by Angle at 45°), the "Game Trees" collection and a Sun, all in one scene. A copy of it,
with "Game Terrain" turned into a mesh with its modifiers applied (so the hard and smooth edges go to the game as normals) and renamed "Set - collision",
saved as prep.blend, feeds all three scripts:
  Blender -b -P bake_shadows.py -- prep.blend BAKE 4096          (the scene's Sun sets the angle: it logs az/el; put the same in index.html, the new map's LOOK_DEFAULT)
  Blender -b --factory-startup -P build_set.py -- prep.blend ffa-newmap/models OUT FORT.blend --tex Terrain_game_ready/Set_game_baked_8192.png --shadow BAKE/Set_shadow.png
  Blender -b --factory-startup -P build_trees.py -- prep.blend OUT
then copy OUT's Newmap.glb, Newmap_col.glb, Newmap_sun.png, Newmap_trees.glb, Newmap_trees_col.glb and BAKE's Newmap_sun_set.png into models.
(Blender 5.3 opened the 4.5 file's Smooth by Angle modifiers with no node group: set them to the bundled one before saving the copy.)

Set dressing and a bigger sun grid (2026-12-14, later):
  Blender -b RENDER_set_v07_game.blend --factory-startup -P build_props.py -- PROPS     (Newmap_props.glb, Newmap_props_col.glb, props.blend)
The bake then takes prep.blend with props.blend's objects added (so the props cast shadows and are in the sun grids). The grids now hold every tree whole
(LO/N/COLS in bake_shadows.py, the same in index.html's level sun), and the trees' own grid has the other trees' shadows: only a tree's leaves within 2 m
of a point are left out (NEAR), which kept them from shading themselves in blotches.
