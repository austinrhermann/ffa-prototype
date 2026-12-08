set -e
cd /PATH/TO/BUILD
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b work.blend --python-exit-code 1 -P assemble.py 2>&1 | grep -E "^ASM (wrote|Fort|edge|tiled|plain|terrain)|Error|line [0-9]"
R="/PATH/TO/FPS/ffa-newmap"
cp out/Newmap.glb out/Newmap_col.glb out/Fort_set.glb out/Newmap_sun.png "$R/models/"
rsync -a --delete --exclude .git "$R/" ../newmap/
