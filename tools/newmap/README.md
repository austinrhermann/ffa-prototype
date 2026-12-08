How the new map (?map=new) is built from James's sculpt (Terrain_game_ready/Terrain_sculpt_v3.blend).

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
