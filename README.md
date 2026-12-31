# The Space Explorers

Browser free-for-all shooter built with three.js. Characters, weapons and props come from the Blender asset library (exported to `models/*.glb`).

## The game

One level, the fort (`levelFortress` in `index.html`), with the start flow below. There's no `?dev` mode, no other maps, no Test Drive and no Shooting Range any more (they're in the git history before the fort-only cleanup).

- **Title page.** The splash (`splash.png`) and a loading bar on black. Once the fort is in, the black fades to a slow orbit of it (±5°; `TITLE_CAMS`), and the host gets **host a new game**.
- **Host Options** (the host only, yellow card):
  - **Time of Day**: Day, Dusk or Night (`TIMES` in `index.html`). Everyone in the game, and invited friends still on the start page, get the host's lighting. **Fine-tune lighting** opens the sun, shadow and sky sliders (also in Settings, host only). Every page load starts from Day.
  - **Game Type**: Team battle (Team A in red against Team B in yellow) or Free for all.
  - **Bots**: No (the default), or Easy / Medium / Hard. With bots on, they fill the game up to 8 players (4 a side in a team battle).
  - **Copy invite link.**
- **Your character** (everyone, white card): your name (remembered in your browser) and, in a team battle, the two sides, each with the names of who's on it. **Go!** goes in once you have a name and a side (in a free for all, just a name).
- **Pause** (Esc) shows the same two cards; changes take effect on **Go!** (a new game type or bot setting starts a new round).
- **Sun and moon**: with the look, the sky shows one of them, exactly where the level's light comes from (`SUN_DIR`, the look's `az` and `el`, which are the renders' sun lamp the fort's shadows were baked from): a big yellow sun by day and at dusk, a smaller blue crescent moon at night (`updateSkyDiscs`).
- **Headlights** (`headlights.js`): at Dusk and Night, every vehicle with someone aboard lights the way ahead (the truck and the jeeps two lamps, the motorcycle one). Each lamp's cone has its own little shadow map, so it stops at walls and people. In daylight they're off and cost nothing.
- **Weapons and ammo**: everyone starts with the Pistol and the Carbine (both loaded), 2 D batteries, 1 F battery and a flashlight. There are just two kinds of battery: yellow **D** (every gun but the Master Rifle; one fills a clip) and red **F** (a grenade, a mine or an F tube shot). The A batteries are gone. The other weapons are prizes, with few of each on the Fortress: one Master Rifle (beside the Computer in the tower room), one F tube (on the hilltop beside the truck), two Izus (the back corridor, the hill across the valley) and two Battery Guns (the courtyard, the valley floor by the road). There are no Pistols or Carbines lying about. The Master Rifle comes with two clips of 5: a second between shots, 3 seconds to put in the next clip; it's the only way to get its clips.
- **Scavenging**: when someone dies, everything they carried falls out. Their weapons lie there for 20 seconds (`game.dropLife`); then a Pistol or Carbine is gone and anything else is back on its spot. A spot only fills again once fewer of its weapon are about than there are spots for it (`PICKUP_LIMIT`), so there are never more than that many in a game. All their batteries fall, up to 4 D and 2 F (`game.dropD`, `game.dropF`), and what you see is what's there: one battery on the ground for each one they had. They spill from chest height, bounce and roll onto their sides (`spillBats`). They lie there 30 seconds (`BAGS`, `BAG_STAY`): walk over them to take what you can carry and the rest stays. Nothing on the ground spins or bobs any more: the level's battery packs stand on the ground, and weapons lie on their sides as if someone set them down (`lyingGun`), each turned its own way. Each weapon's spot has the nearest ammo spot pulled in beside it, so guns and ammo sit in little piles (`pileUp`).
- **The knife**: everyone has one, though it isn't seen on them till it's in the hand. **X** is a quick stab with the left hand, the gun staying in the right: off the belt, back, in, and away again (0.75 s; it lands after 0.25 s, when the blade does, and you can't shoot till it's nearly over). With no shots left and no battery for any gun you carry, the guns go away and the knife comes out and stays out: click to stab, quicker (0.5 s). The first battery or loaded gun you find puts a gun back in your hands. Bots do the same. The poses are `KNIFE_ACTS` (as others see you) and `FPV_STAB` and `FPV_SLASH` (your own view) in `index.html`.
- **Flashlights**: everyone has one; **L** turns it on or off, and it starts on at Dusk and Night. It's a lamp like the headlights (`flashBeam`, drawn by `headlights.js`), so it only shows when it's dark, or by day in the bunker's dark places; the bots' are on whenever it's dark and in the bunker. Its beam fades in gradually from its edge, 56° across (`cone: 0.883`), to full brightness in the middle 20° (`band`), half bright about 42° across; your own in first person fades all the way to the very middle. Everyone else's starts at their chest and is carried low, 31° below where they look (`FL_LOW`), so the light lands on the ground just in front of them; in third person yours starts at your chest too, by the right shoulder, pointing at what the crosshair is on. Eight lamps at once at most (the nearest).
- **Keys**: 1–3 or the wheel pick between your three weapons; **L** is your flashlight; **X** is a knife stab and **F** a grenade (hold to cook, let go to throw; right-click while it's out makes it a mine, stuck to the floor, wall or ceiling you're looking at within 3.5 m; anyone can shoot a set mine to blow it up, and only people near a mine hear its beeps); **V** switches first and third person (Settings > View; in a vehicle V is still chase or seat). In the chase view behind a vehicle, moving the mouse up takes the camera down.
- **The end of a match**: a moment after the winning kill, everyone sees the winner (or the whole winning team, up to 8) standing along the front edge of the tower roof, the edge facing the truck, with their names over their heads. The camera swings slowly round in front of them from a little below. Beside it are the trophies and the stats table (kills, deaths, K/D, accuracy, headshot kills, longest run of kills), and the host's **New game** button. Trophies go to whoever did best at something: Top gun, Survivor, Sharpshooter (best accuracy, 20+ shots), Headhunter, On a roll, Heavy hitter (most damage), Up close (knife kills), Fearless (most deaths) and Pacifist (fewest kills); ties share one, and nobody gets one if everyone tied. The host counts everything; each guest counts its own trigger pulls and sends them in its updates (`sh`). The roof spot is `VIC_ROOF` in `index.html`.
- **Draw** (pause screen, or P): a pen and a spray can instead of your weapons. The tools are put away while you're in a vehicle.

Invited friends skip the title page and connect straight away, so they see the picks live. **Main menu** on the pause screen goes back to the title page; a host leaving ends the game for everyone who joined.

## Stop motion

Characters are drawn at 12 poses a second (`ANIM` in `index.html`) in a game that runs at the full frame rate. While playing, `\` draws the whole game 24 times a second instead (`PIC_FPS`), and back; the characters stay at 12. The browser remembers it, and only you see it.

- Only the drawing of characters steps (`stopApply` and `stopRestore`, either side of `renderWorld`): the game, its collisions and what it sends to others run as ever. Your own first-person hands step too, held against the camera, so the gun stays where you aim.
- Bodies still glide between poses. `ANIM.move` makes them hold their place too, so feet stay planted; a running body is then drawn up to a step behind where it really is, and your own shots are tested against the bodies as drawn (`stopAim`).
- The game runs at full speed under the 24 (`picDue`): the last picture stays up in between. Muzzle flashes and tracers wait to age until they've been in a picture, so none are missed. The text and meters over the picture aren't slowed.

## Animations from Blender

`clips.js` holds the animations made in James's CloudRig file, written by `tools/export_clips.py` (how to run it is at the top): Idle, Walk, Run, Crouch, Sneak (the three gaits also as sidesteps, Left and Right), Jump, Fall, Land and Land Hard, and for the hands Recoil, Reload, Grenade, Throw, Toss and three Holsters, at 12 poses a second. They replace the old posing in code (`playRig`, `poseUpper`).

- **The whole body plays the clip and the aim goes on top.** The chest, head and free arm turn with the aim after the clip; the gun arm is carried by its shoulder but stays exactly on the aim. A gun held in both hands keeps both hands. In first person your own arms and chest don't play it, only your legs.
- **Walk, Run and Sneak go by distance covered**, so planted feet don't slide. The exporter measures how far a loop travels from the foot on the ground. Backwards plays it in reverse; going mostly sideways plays the sidestep, with the legs turned the rest of the way.
- **Jump goes by how fast you're rising or falling**, so its eight poses fit a hop or a full jump. A long drop turns into Fall. Landing on the spot plays Land, or Land Hard after a long drop (faster than 12 m/s), slower and deeper the harder it was. Landing on the move mixes the stride with the sneak for a moment, longer after a long drop. It only looks slower: movement speed doesn't change.
- **The weapon clips move the hands, the chest and the head only** (`actPose`, over whatever the body is doing). Recoil is the difference from its last pose, scaled per gun (`KICK`); Reload is stretched over the gun's reload time and the left hand finds that gun's own battery slot. Swap is Holster forwards with the old gun, then backwards with the new one (`HOLSTER` says which holster). A gun picked up with both hands full is put away by the left hand. Bots throw with the left hand.
- **Aiming is worked out, not a clip**: the gun comes up until its own sights (`SIGHT`) are at his eye, and his head tips onto it. None of this plays in your own first-person arms.
- What others are doing (aiming, reloading, a grenade in hand, throwing) is sent as `ax`, see `actFlags`.
- Turning on the spot, the feet stay put until the body has turned about 37 degrees, then catch up.
- Only the poses made in Blender are shown, nothing in between (with `ANIM.step` off, the game smooths between them).
- After a new export, raise the `?v=` on `clips.js` in `index.html`.

**Bodies fall as rag dolls** (`DOLL`, `dollStart`, `dollStep`, `dollPose`): fourteen weights joined by rods, starting in the pose and at the speed they died with, pushed by what killed them (`pushFrom`), falling onto the level's own triangles. They hold themselves out stiffly until they're down (`D_HOLD`, `DOLL.stiff`, `DOLL.calm`). They settle in a second or two and are then left alone. Each machine works out its own, so they can land slightly differently.

**Worn gear sways by itself** (`SWAY` and `swayGear`): each thing hangs from a point on a spring, so steps, landings, stops and turns swing it. How far, how fast and how soon it settles are set per item in `SWAY`; `SWAY_K` turns all of it up or down. Nothing has to be animated for it.

## Characters

**Pirates put together from one kit.** The start page has the two sides (team battle only) over the characters (`showPick`), and everyone already in, by name, in their side's colour; the bots are the first pirate. Each character is one line in `CHARS` in `index.html`: whose painted head, jacket, hands, pants and boots they wear, which of the body's shapes are on (jacket, beard, long hair...), and a hat and a backpack, each in one of two paint jobs. Every animation, grip, hit box and rag doll is the same for all of them.

```js
{ name: 'Example', body: { head: 3, jacket: 2, pants: 4 }, shapes: ['Jacket', 'Beard'], hat: 'Hat Sun B', pack: 'Backpack Round A' },
```

The parts are `models/Pirate_Kit.glb` (skeleton, body, shapes, hats, packs, and the guns and batteries they carry), the painted bodies `Pirate_Body_1.jpg` to `4`, and the hats' and packs' two paint jobs, `Pirate_Acc_A.jpg` and `B`. The bodies' paintings are laid on one sheet as the game loads, so a new character adds no download and no texture. In a team battle that sheet has a band on each arm (`Pirate_Bands.png` says where), red for Team A and yellow for Team B (`BAND_COLORS`); in a free for all there are none. The code still calls the sides `midas` (Team A) and `pirates` (Team B), and so do the older notes below; the old characters aren't in the game any more.

`tools/build_pirate_kit.py` writes all of those files from James's `Base_Pirate_v4_system1.blend` and the pictures in `Textures` beside it, which are only read; run it again whenever they change. What is visible or switched on in the file doesn't matter. A new hat or backpack needs `Hat`, `Helmet` or `Backpack` in its name and a place on the UV map called `Accessories`; a new body painting goes at the end of `BODIES` in the script and `BODY_ART` in `index.html`. (`tools/build_base_character.py` made the one body used until 2026-12-30, `Pirate_Base.glb`.)

```sh
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b "<Base_Pirate_v4_system1.blend>" --python tools/build_pirate_kit.py -- models
```

Then give the pictures their margins again (and after exporting the map, its trees or props, or a gun): `tools/add_margins.py` fills everything between the pieces of a texture with the nearest piece's colour, so no dark or pale seams show when it's drawn small. Models that already have them are left alone.

```
"/Applications/Blender 5.3.app/Contents/MacOS/Blender" -b --factory-startup -P tools/add_margins.py -- models
```

What he carries is modelled onto the body (`Worn_*`, from the Accessories collection) and only shown or hidden (`gear()` in `range.js`): the Pistol, Carbine, Izu and Battery Gun while they're not in his hands, four D batteries (from the top down) and two F batteries. The Master Rifle and the F tube have no place on him yet, so they still hang on his back the old way. The guns in his hands are still the game's own models.

The rest of this section is about the old bodies. They are still in `models/`, but nothing loads them.

Seven characters and the Midas carbine come from the Blender asset library (`00_Exports`, T-pose Rigify rigs). `tools/build_characters.py` turns them into the game GLBs (body, head and worn gear skinned to the DEF- bones; handheld guns, mortar and shield left out):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_characters.py -- "<00_Exports folder>" models [name ...]
```

Eli, Beto, Zeke and Deigo are `Soldier_2_heavy`, `Soldier_3_thin`, `Soldier_4_bigframe` and `Soldier_5_smallframe`; Apprentice, Master, Officer and `Midas_Carbine` keep their names. The new characters have no baked gun, so `poseArms` in `index.html` swings their arms down from the T-pose into a carbine grip when the models load. The Apprentice, Master and Officer faces use their painted head textures only: the projected face details (eyes, brows, mouth) don't export. The game no longer loads these three (the Pirates replaced them on 2026-11-22), but their GLBs and build entries stay.

### The Pirates

The Pirate team is Zeli, Veto, Reke and Heigo: Eli, Beto, Zeke and Deigo repainted in Procreate from the paintable exports (USDZ, one Body, Head and Gear picture each). `tools/build_pirates.py` puts each repaint on its soldier GLB directly, so the rig, skin and mesh stay exactly the soldier's: Body and Head keep their UVs and get the new pictures, and the worn gear becomes one mesh on the painted gear atlas (one draw call instead of up to eight). Vertex colours the game doesn't draw are dropped, and pictures are JPEG at body 1024 and head and gear 512.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_pirates.py -- "<folder with Zeli.usdz, Veto.usdz, Reke.usdz, Heigo.usdz>" models [Pirate_Zeli ...]
```

### Posing characters (Blender Pose Kit)

Real posing is deferred to animators. Normal play currently keeps the procedural poses; the committed Eli pose file is unposed and is ignored. Each weapon switches to an authored hold only when both its posed `hold_<weapon>` clip and matching `Socket_<weapon>` exist. Missing or unposed clips keep the procedural behavior, including crouch and death. First-person weapon placement is unchanged.

For a future animator handoff, use Blender 5.0.1 at `/Applications/Blender.app`:

1. Link **both** add-on files into Blender's add-ons folder. “Install from Disk” copies only one file and misses the shared `chars.py` dependency:

   ```sh
   mkdir -p "$HOME/Library/Application Support/Blender/5.0/scripts/addons"
   ln -s /Users/austinhermann/Documents/GitHub/ffa-prototype/tools/ffa_pose_kit.py "$HOME/Library/Application Support/Blender/5.0/scripts/addons/"
   ln -s /Users/austinhermann/Documents/GitHub/ffa-prototype/tools/chars.py "$HOME/Library/Application Support/Blender/5.0/scripts/addons/"
   ```

   Restart Blender, then enable **FFA Pose Kit** under Preferences → Add-ons.
2. Run setup once per character, substituting the source folder and character name:

   ```sh
   /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/ffa_pose_kit.py -- setup "<00_Exports folder>" "/Users/austinhermann/Documents/GitHub/ffa-prototype" Soldier_2_heavy
   ```

   The local source folder is `/Users/austinhermann/Downloads/Asset Library/00_Exports `, with a **trailing space**; preserve it inside the quotes. Setup creates `<source>/Poses/<Char>_poses.blend` without changing the source character file. Pose files already exist for Soldier_2_heavy and Master; the other five still need setup.
3. Open that pose file and use the **FFA Pose Kit** tab in the viewport's N-panel. Choose a weapon and pose its Rigify controls at frame 1. Face the gun along Blender **−Y**, keeping it level. Move and rotate `Socket_<weapon>` to seat the gun; move the socket rather than the preview gun. Click **Key Pose** before changing poses, and **save the .blend** so future exports retain the work.
4. Author `hold_pistol`, `hold_carbine`, `hold_rifle`, `hold_shotgun`, `crouch` and `death` as needed. Only the legs are used from crouch. Pose death standing upright; the game supplies the backwards fall. Keep action/socket names and DEF bone names unchanged. Partial posing is supported.
5. Click **Export Poses** with the Game folder set to this repository, or run:

   ```sh
   /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/ffa_pose_kit.py -- export "<00_Exports folder>" "/Users/austinhermann/Documents/GitHub/ffa-prototype" Soldier_2_heavy
   python3 tools/inspect_poses.py Soldier_2_heavy
   ```

   Export writes `models/poses/<Char>.glb`. Check the inspector's rest/reachability results, inspect the game preview, then commit the GLB.

To check poses, serve the repository and open `http://localhost:8000/?posecheck`. The character preview opens directly: select a character, press **1–4** for pistol/carbine/rifle/shotgun, **C** to toggle crouch, and **K** to replay a death. A corner label lists each pose's authored/procedural source. Changing weapons or toggling crouch returns from the death preview. Shortcuts work while the menu is visible and focus is outside a text field or selector.

Use `http://localhost:8000/?posecheck&posefixture` to exercise the authored paths without Blender. **`?posefixture` is test data only**: it gives Eli a raised pistol hold, deeper crouch and asymmetric death pose; his other weapons and all other characters remain procedural. It writes no assets and has no effect when the flag is absent.

## Run locally

Any static file server works (the game fetches `models/` at runtime, so opening the file directly won't load assets):

```sh
npx serve .
```

## Deploy (Vercel)

Import the repo in Vercel, framework preset **Other**, no build command, output directory `.`. Every push to `main` redeploys.

### Sharing and iPhone checks

Start at the public production URL, [ffa-prototype.vercel.app](https://ffa-prototype.vercel.app). Generated deployment/preview URLs may require Vercel sign-in; a host being able to open one does not mean a friend can. Check a URL in a private browser before sharing it. Vercel protection is controlled in the project's dashboard, not `vercel.json`.

Use **Share invite link** (the device's share sheet, when supported) or **Copy invite link** inside Host Options. These include `?join=<hostId>`; sharing the browser address bar from a host's page shares the base game instead. The invite field can also be selected and copied manually. If clipboard access is unavailable or denied, Copy opens selectable text. Invites preserve `test` and Vercel share-link access parameters, but omit pose/debug switches.

Keep the host's tab open and in the foreground while friends join and play. Reloading the host starts a new session and needs a fresh invite. An unavailable host or failed connection shows **Retry connection**; guests cannot enter gameplay until their connection opens. Returning through browser Back/Forward reloads the session because leaving the page closes its network connections.

Run the dependency-free regression checks with Node.js:

```sh
node --test tools/check_browser_compat.cjs
```

Before releasing, test on physical iPhones in Safari, Firefox, Chrome and Edge, using two devices and both Wi-Fi and cellular:

1. Open the production URL in a private tab with no Vercel login. Confirm the title, character picker and fort load, in portrait and landscape.
2. Host in Firefox, use the in-game Share/Copy action, and open the invite in Safari. Repeat with Safari as host and the other browsers as guests. Confirm names/character selections sync, then join and test movement and firing.
3. Cancel the share sheet, and test copying with clipboard access denied. The visible invite must remain available to copy.
4. Close the host and open the stale invite. Confirm a useful error and Retry; then use a fresh host invite. Also test losing the guest's connection and retrying.
5. Navigate away and Back, rotate the phone, and switch apps. Confirm the game recovers or offers a clear reload/retry rather than a frozen loading screen. Fullscreen is optional; test browser mode and Add to Home Screen separately.

Then on computers, Windows above all (most desktop bugs only show there), in Chrome, Edge and Firefox, plus a Mac:

1. A Windows laptop with a touch screen: clicking Play with the mouse must lock the mouse and show no touch buttons; tapping Play with a finger gives the touch controls. A PC with no touch screen must never show the touch buttons.
2. Mouse look: flick fast with a gaming mouse (high DPI, 1000 Hz). The view must not jump on its own, at the moment the mouse locks or later. With Windows' "Enhance pointer precision" on, Chrome and Edge must turn the same amount however fast a flick is.
3. Press Esc and Play again straight away: the game must lock the mouse within about a second, with no second click.
4. Mouse side buttons (Back/Forward) and Alt, Space, ' and / must not leave the page, open a menu or open Firefox's quick find. Alt+Tab or the Windows key in the middle of a run, then back: you must not keep running.
5. Display scaling at 100%, 125% and 150%, and a 120-165 Hz screen: the game must play at the same speed as at 60 Hz.
6. A laptop with two graphics chips should use the strong one. With the browser's hardware acceleration off, the game must start at Low graphics and say why.

The Node checks cover code paths, not actual iOS browser behavior or connectivity across networks. Multiplayer still depends on public PeerJS signaling and a public TURN fallback; cross-network reliability requires verifying those services and, for production guarantees, operating a supported relay.

## Fortress: the island to the south

The Fortress level (`?level=fortress`, the default) has grown (Austin's drawing). The fort and the old island are as they were; the island now carries on south around its old southern half, out to a new coast, and the shed is gone.

- **Spawns:** the Pirates start in clearing **A** (south-west) and Midas in clearing **B** (south-east), each reached by a road. Both sides' bots head for the fort from their clearings (`piratesAdvance`). The spawns behind the shed are gone; the road behind the hill (where Midas used to start) is a free-for-all spawn now. The jeep (the truck) is back where it always parked, on the road behind the hill. The valley is widened there (a level pad, `FORT_EXT.pads`, cut into the hillside by `regradeGround`) and the bots' walking map leaves out the spot the truck stands on, so they path round it instead of getting stuck.
- **Roads:** both branch off the road that runs from the fort's gate down the valley (A about 45 m down it, B at its end by the truck) and are levelled for vehicles: no steeper than 9%, 3.8 m wide, flat within 2.2 m of the middle. The old ground is cut and filled to them at load (`regradeGround`; the road profiles are `FORT_EXT`, printed by the build script), and the new ground is built to the same profile.
- **The southern lobe** (Austin's second drawing, 2026-11-21): the island grows south again, to about z 160. Its land steps down in low hills from the clearings (24 to 26 m) to a pale sandy shore a little over the sea (which is at about y 6 there), with a small flat-topped hill near the beach (`HILLS`) and the old divider ridge tapering down into it instead of ending at the old coast's cliff (`CREST`). A third road, C, loops from clearing A down the west side, past the dock and round the hill, and back up to clearing B; it's allowed steeper than the others (up to 30%, `ROAD_GRADE`), and the truck climbs its steepest stretch from a standstill. More trees stand where he drew them (`L.trees`); no tree's trunk stands within 3.6 m of a road's centre line (`ROAD_CLEAR` in `addTrees`). The dock is built in the game (`L.dock`, `addSetExtras`): an 8 m wide deck of planks on beams and posts, from the beach 20 m out over the sea, with two bollards at its end. The bots' walking map (`fortNav`) and the coarse grid (`cs: 3.0`) grew to take it in.
- **Mountain divider:** the old south hill carries on south as a steep rock spine to the south coast, so the two clearings can't see or walk to each other except round the north end (over the old hill, or up the roads). The bazooka is on its crest.
- **Bunker:** a small concrete door (the doorway and a little padding) in the west face of the hill west of the fort, tucked in beside the big tree and facing west (the room's floor is the ground by the door, 25.4). It's an open doorway: no door (until 2026-11-21 a steel one that opened, shut and locked from inside, with health once locked). Behind it is a small room, and from the room a tunnel runs east, stays level under the hill, turns north and climbs and ends in the same cellar the shed's tunnel does on Minimal + tunnel, so the way up into the fort is the one there. Bots take it as their third way in (the front twice in every four, then the back trail, then the tunnel). The bunker's room, its tunnel, the cellar and the stairs up have no lights. Whatever the time of day they're pitch black (`DARK`: boxes in which every toon surface drops its sun, sky and fill), so you need your flashlight (**L**, or the **Light** button on mobile) to get through; by day it works there too. Their walls, floors and stairs wear the truck's grey paint, given more contrast and made to tile in big 22 m repeats (`grungeTex`, `skinTunnels`, `TUNNEL_TILE`), so the flashlight shows a worn surface instead of a flat colour.

The new ground is built by `tools/build_fortress_ext.py` (the command is at the top of the script): it adds a second ground mesh to the Fortress set, painted in the old ground's own palette (the dominant colours of its map: olive, dark olive, dark green, taupe, and the pale grey-pink of the road), and writes `models/Fortress_ext.glb` (picture, with its texture, and the roads) and `models/Fortress_ext_col.glb` (collision); the game adds them to the Fortress set when it loads. `tools/fortress_ext_terrain.py` has the shape: `DESIGN` is traced from the drawing (coast, divider, roads, clearings), and the new ground lies over the old, higher where it fills the old coast's banks and 0.6 m under it elsewhere, so the two meet without a seam. The hill over the bunker (`FORT_BUNKER.mound`) is made by `regradeGround` too, raising the old ground, with a level apron in front of the door (`mound.apron`): the door is cut into a cross slope that was a metre higher on its right than its left. The bunker, its tunnel and its door are built when the level loads (`FORT_BUNKER`, `buildBunker`, sharing `tunnelKit` and `buildCellar` with `buildTunnel`), and the Fortress's definition (`levelFortress`) has the spawns, pickups and the bots' ways in.

## The fort

The **Fortress** level (`?level=fortress`, the default) is James's hilltop fort on an island, played as a team free-for-all (Midas against the Pirates). (It started as a tower defense, Defend the Fort, with waves of pirates riding in by truck, a Master, an Apprentice and the Computer's cannon; that mode was taken out on 2026-11-03.)

- **The Computer** in the tower room: press **E** next to it for the radar, a map with everyone on it (it no longer works the gate).
- **No doors** (since 2026-11-21): the gate's passage, the tower doorway, the bunker and the cellar door into the fort are all open for good. The gate's two doors are gone; its shape in the set is out of play every round (`setGate(true)`), so there's no gate health and no siege. Before, it had doors that could be shut, shot down and shut again; the tower door could be locked and broken down; the bunker door locked.
- **Leaning out**: press up against the parapet on the wall walk (or the tower room's front window) and look down, and your head goes out over the edge. Once you're out you can look left, right and up without pulling back in; step back from the wall to come in.
- **The roof**: in the computer room, walk into the back window and you're carried out and up the ladder; walk off the roof's edge at the ladder and you're carried back down into the room. You're turned about on the way, so walking on takes you onto the roof or into the room (`walkRoofClimb`). A clear way leads past the props from the ladder to the front edge. Bots don't follow you up.
- An invisible fence runs along the rim of the valley between the fort and the hill so bots stay on the road side.
- The bots find their way on a walking map of every floor the host builds when the level loads (it leaves out anywhere a body wouldn't fit at head or waist height, such as along the side of a staircase).
- White health boxes in the courtyard, on the wall walk, in the back corridor and in the tower room.
- **Look**: the fort is lit the way the Blender renders are, by their compositor's own rules (`tools/build_fortress.py` reads them out of the set):
  - **Where the sun reaches is baked.** Every surface of the set carries the render's lit-or-shadow mask (Cycles, from the render's sun lamp, with its threshold), so the fort's shadows are the render's: dark interiors, no light leaking through walls, no flickering edges. Real-time shadows are only for what moves (characters, trucks, doors), and what moves is lit by a grid of where the sun reaches (`models/Fortress_v5_sun.png`), so a soldier walking into the tower goes dark with it, and so does your gun.
  - **The renders' colours**: lit surfaces at the renders' exposure, shadowed ones much darker (a touch lighter than the renders', so attackers in shadow stay visible), a blue haze that grows with distance (on the new map from 40 m to 140 m), and the renders' sky gradient, deep blue overhead.
  - The host's **Fine-tune lighting** (Host Options, or Settings) changes the sun (for what moves; the fort's own shadows are baked), the lit and shadow colours, the edge and the sky live, for everyone; **Copy settings** copies them for `LOOK_DEFAULT` or `TIMES`.

The level is built straight from the render set, `SE4_Asset Library/Sets/Fortress/RENDER_set_v05_sky.blend`, by `tools/build_fortress.py` (the command is at the top of the script):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b "<SE4_Asset Library>/Sets/Fortress/RENDER_set_v05_sky.blend" --python tools/build_fortress.py -- models
```

It takes what the render camera sees, with every modifier (mirrors, solidify, booleans, arrays) and geometry-node scatter applied as in the render, and leaves out the cameras, the characters posed for the shots, the wrecked truck on the road, the render-only cannons and a grey placeholder box in the courtyard. It takes about two minutes, most of it Cycles baking the sun (on the GPU). It writes three files:

- `models/Fortress_v5.glb` is what you see: the fort, the terrain and the props whole, the heaviest plants simplified, objects merged by material, textures shrunk to JPEG, geometry Draco-compressed (about 10 MB). Each object has a second UV map and its baked sun mask as the material's occlusion texture. The LEDs and the computer screen glow. Textures the .blend points at but that have moved are looked up in the set's `Textures` folder, `tools/textures` (the computer screen's map, which isn't in the asset library any more) and the rest of the asset library.
- `models/Fortress_v5_sun.png` is where the sun reaches, every 0.5 m over the play area (`SUN_GRID` in the script; `levelFortress` in `index.html` has the same numbers): slices by height, nine to a row.
- `models/Fortress_v5_col.glb` is what everything collides with, shoots at and walks on: simplified terrain, the fort exact, props as boxes, no plants, the closed gate as a box named `Front_Gate`, and the way from the back corridor up to the wall walk trimmed open (`RAMPS` and `TRIM` in the script). Every staircase is a smooth ramp with walls down its sides, a little wider than its stairs; the steps under it, the edges of the floors at its ends and (for the tower's flights and the computer room's metal steps) the staircase itself are cut away, so nothing catches your feet. The props on the wall walk (crates, batteries) have no collision: you walk through them.

The earlier files were built from an intermediate export of the set that had lost its mirror modifiers (half of the courtyard's scrap truck, the tower's metal steps and other mirrored pieces were missing), and the terrain and computer room were simplified until they broke up.

### The Cargo Truck

`models/Cargo_Truck.glb` is built by `tools/build_truck.py` from the asset library's Cargo Truck. The intact truck comes from `Cargo_Truck_v3.blend` with its container switched on, and the wreck from `Cargo_Truck_v4_damage.blend`:

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_truck.py -- "<SE4_Asset Library>/Vehicles/Cargo Truck" models
```

The file holds the body, the wreck, a left and a right wheel, the steering wheel on its column, and empties for the wheel centres, the eight seats, the container's open back and three cover boxes (the script's header lists them). `vehicles.js` (`setModel`) reads it, so the truck drives on the model's own wheelbase, track and wheel size; until it has loaded, the truck is built from boxes as before. The metal texture (`Untitled_Artwork 1 copy 2.psd`) isn't in the asset library, so the metal parts use their tint colour.

### The Officer Jeep

Each side has one at its spawn: the Pirates' beside the spawn ring in clearing A, Midas's in clearing B, both on the side toward the fort and pointing at the road there (`vehicles` in the Fortress level). Four seats, all facing forward: the driver and a passenger in front (left and right side, as in the truck) and two behind (climb in from the back). Its handling is halfway between the motorcycle's and the truck's: each setting is the middle of theirs (preset `jeep` in `vehicles.js`; Tab tunes it like the others). Its body is armour like the truck's (`JEEP_ARMOR`) with the windshield and side windows open, so whoever's inside can see and shoot out.

`models/Officer_Jeep.glb` is built by `tools/build_jeep.py` from `Officer_Jeep_v3.blend`, laid out like the truck's file. The model has no interior or damaged version, so the script adds a plain floor, dash, steering wheel and four seats, and the wreck is the same jeep sat down a little (the game darkens it). The glass is left out:

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_jeep.py -- "<path>/Officer_Jeep_v3.blend" models
```

## Multiplayer

- Open the site: you're the **host**. The start screen shows an invite link (`?join=<id>`) to send to friends.
- The host's browser runs the match: level, bots, difficulty and score limit, plus all scoring, pickups, grenades and gas cans.
- **Guests** opening the link only pick a name and character, then join.
- Networking is peer-to-peer WebRTC via [PeerJS](https://peerjs.com). The free public PeerJS server is used only to introduce players; game traffic goes directly between browsers, with a public TURN relay as a fallback for strict networks.
- If the host closes the tab, the match ends for everyone.

## Voice chat

Every player connects audio directly to every other player. The browser asks for microphone access when you join (guests) or when the first friend joins (host). Guests join with their mic muted. Press **M** to mute or unmute; on mobile use the **Mic** button. If mic access is denied you can still hear others.

**Proximity voice** is a host-only toggle in Settings (off by default). Off, everyone hears everyone at full volume, as above. On, you only hear players within a sphere around you: full volume up close, fading out, then silent past about 22 m. Moving apart on the map splits a group's chat into smaller ones; walking back together lets everyone hear each other again. The setting applies live for the whole match.

## Camera

Anyone can turn their camera on, any time, with **N** (or the **Cam** button on mobile); it needs no host setting. Everyone with a camera on gets a small tile in a grid at the top-left of the screen, like a video call's thumbnail strip, labelled with their name. A tile's border lights up while that player is talking (it uses the same mic feed as voice chat, so a muted player's tile doesn't light up). Camera video rides along the same connection as voice chat, so there's nothing extra to connect.

## Text chat

Press **Enter** to open the chat box, type, and press **Enter** again to send (Esc cancels). Messages appear for everyone in the kill feed. On mobile use the **Chat** button.

## Bullet holes and scorch marks

Shots leave bullet holes on walls and anything else they hit, so you can draw on walls by shooting. Grenades and gas cans leave a big black scorch mark on the floor and walls around the blast. Both stay for the whole round and clear when a new round starts or the level changes. Everyone sees everyone's marks, including players who join mid-round.

## Draw: the pen and the spray can

Press **P** (or **Draw** on the pause screen) to put your weapons away and take out a pen and a spray can; P again (or **Weapons**) brings your weapons back as they were. Everything is in `art.js` (`ART` in `index.html`).

- **Pen**: a click leaves a dot, and holding the button draws a line (4 cm wide) on whatever is up to 3.6 m away.
- **Spray can**: the same, broad: a 30 cm line up to 9.6 m away, for as long as you hold the button, with a mist and a hiss. Its round mark wraps onto what it lands on (a curb, a wheel) and stops at an edge instead of hanging off it. The sizes and reaches are `PEN_R`, `SPRAY_R`, `PEN_REACH` and `SPRAY_REACH` at the top of `art.js`.
- **Colours**: six (`PALETTE`: terracotta, mustard, slate blue, olive, black, white). **1–6** pick one, and each tool keeps its own. **Q** or the wheel switches tool. The HUD shows the tool and the colours, and the crosshair is the pen's dot or the can's mark at the distance you're aiming, in the colour (faint when out of reach). Paint never runs out.
- **What it sticks to**: everything you can see.
  - The level, and its doors: paint on a door swings with it.
  - Vehicles: it rides along.
  - Characters, others and bots: it moves with the body. When someone dies, their paint stays on the body and they come back clean.
- **Layers**: each click is a new layer, drawn over the ones before. Bullet holes go on top of paint, and paint goes on top of scorch marks.
- **How long it lasts**: until the round resets or the level changes, like the bullet holes. Past 1500 layers the oldest go.
- **Who sees it**: everyone sees everyone's paint as it's drawn, including players who join mid-round (`pl` messages, in pieces under 24 KB).
- **Safety**: while drawing, nothing hurts you but a fall, and bots leave you alone. With no weapons out you can't hurt anyone either.
  - The tools take a second to come out, and you're only safe once they're in your hand.
  - Going back to weapons ends the safety at once, and the gun takes a second to come up.
- **In hand**: in first person your hand holds the tool upright, low on the right, the forearm coming up from the corner (`HELD_HIP` in `index.html`, `ARM_TURN` and `FPV_UP` in `art.js`). Others see you holding it. The pen (a fat marker) and the can are drawn in code, like the knife, and their caps take the colour.
- **Vehicles and characters by name**: paint on a vehicle part or a character's mesh is addressed by the mesh's name, not its place in the model, because a model's parts can load in a different order on each machine. If a vehicle or a character is rebuilt, its paint goes back on.
- **On a phone**: Draw is on the pause screen. Fire paints, Swap switches tool, and you tap a colour in the column on the right.
- **Where it works**: on foot only: in a vehicle (any seat) the tools are put away.

## Muzzle flash and smoke

Each gun has its own muzzle flash and smoke, seen on your own gun and on other players and bots:

| Gun | Flash | Smoke |
| --- | --- | --- |
| Laser Pistol | Red energy ring with thin spikes | Glowing red sparks |
| Midas Carbine | Four-pointed star | Small light puffs |
| Master Rifle | Big flash with long side jets | Large white plume that lingers |
| Battery Gun | Ragged fireball | Thick dark-grey cloud |
| Uzi | Small four-pointed star | One small light puff |
| Bazooka | Huge orange fireball | Big grey cloud out the back, and a trail behind the rocket |

These are drawn in code for now. To use your own art, add PNGs to an `fx/` folder and set `img` for that gun in `GUN_FX` near the top of the script in `index.html`, for example `img: 'fx/carbine_flash.png'`. Suggested names are `fx/<gun>_flash.png` and `fx/<gun>_smoke.png`, where `<gun>` is `pistol`, `carbine`, `rifle`, `shotgun`, `uzi` or `bazooka`.

- **Flash:** a square PNG (256×256 works well), centred, in full colour on a transparent or black background. It's drawn additively, so black shows as see-through. Each shot rotates it randomly.
- **Smoke:** a square, centred PNG of one soft puff on a transparent background. Draw it white or light grey, because `color` in `GUN_FX` tints it. Several puffs are spawned per shot, then rotated, grown and faded.
- `GUN_FX` also sets each gun's size, timing, puff count and drift, so you can tune those without new art. If a PNG fails to load, the built-in drawing stays and the console shows a warning.

## Uzi (draft)

Mike's machine pistol (`models/Cobray_M11.glb`, modelled on a Cobray M11 in the style of James's guns and painted by Mike; called the Uzi in game). It's the SMG: 16 shots a second for less damage per hit than the Midas Carbine, so it wins up close, but it sprays (0.20 hip spread at 40 m and beyond) and its bullets weaken with distance (full damage to 10 m, half from 30 m; `falloff` in `WEAPONS.uzi`, bots too). 32-round magazine, quicker reload. Its sound, `sounds/uzi.wav`, is original, made in code and levelled to match the carbine. The numbers are a first draft in `WEAPONS.uzi`.

It isn't on any map yet while it's being tuned. To try it, add `?give=uzi` to the address (or `&give=uzi` after an invite link): you spawn with it every life. It works for any gun, e.g. `?give=rifle`. A dropped Uzi can be picked up by others in that game.

## Headshots and the Master rifle

- **Master rifle:** a headshot kills, and so does a shot through the middle of the upper chest, from the front, back or side (the top half of the torso, its middle three quarters across and front to back, `core` in `makeBotMesh`). Anywhere else (stomach, arms, legs) takes half your health, so two of those kill. Aiming down its sights zooms about 4× (`fov: 21.7`, 40% more than before). A bot's rifle hit kills about half the time.
- **Midas Carbine:** a headshot kills; a body hit does 22. Bots' carbine headshots still do 58 (`botHead`), so a lucky bot burst doesn't one-shot a player.
- **Fortress gate:** gone since 2026-11-21 (it had `hp: 800`, and took bullets and blasts while shut).
- **Stuck bots:** a bot that makes no headway for 1.5 s on its way somewhere (a lip the walking map thinks it can step, a parked truck) keeps off that spot for 20 s and plans another way (`walkFine`, `blockT` in `fortPath`).

## Controls

WASD move · Shift run · C crouch · Space jump · Left click shoot · Right click or X aim (X toggles; Ctrl-click is a right click) · R reload (it also reloads by itself when empty) · Q, wheel or 1–5 switch weapon · F or G grenade (hold to cook) · E use (computer, vehicle, take over a soldier), otherwise knife · P draw (pen and spray can) · M mute · N camera · Enter chat · Tab scores · Esc pause

Every action has a key, so a one-button Mac mouse or a trackpad can play everything. A scroll-wheel swipe switches weapon once, however long the swipe keeps scrolling. Short hints appear the moment they matter (the keys, low ammo, the wall walk, the computer, the vehicles) a few times per browser, then stop.

## Bazooka, grenade and shed (`tools/build_new_props.py`)

`models/Bazooka.glb`, `models/Grenade.glb` and `models/Shed.glb` are built from the sketches by a Blender script (no source file needed):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/build_new_props.py -- models
```

- **Grenade**: the thrown frag grenade (and the one in your hand while you cook it) now uses the model; it tumbles in flight.
- **Bazooka** (key 6, `?give=bazooka` to test): one rocket in the tube, 2 spare (4 at most; an ammo box adds one), 4.5 s reload. The rocket flies at 38 m/s and blows up on the first wall, soldier or truck it touches: 11.5 m blast, up to 240 damage (you take half from your own). A bazooka waits inside the shed on each map (on Minimal + tunnel, on the middle hill instead); it comes back 60 s after someone takes it, and dropped ones expire like other guns. Bots don't pick it up or use it yet.
- **Shed** (no longer used: it was for the Minimal map, now gone): a 3.6 x 2.8 m hut you can walk into (`sheds: [[x, z, yaw], ...]` in a level's definition; the door faces +z at yaw 0). E at the door opens and shuts it (a shut door blocks movement, bullets and sight); bots open a shut door when their way goes through it. `shedCut: true` cuts away ground that pokes up through the floor (Minimal has it). A bulb lights the inside, and there is a window in the front and one in the back. A level's `clearTrees: [[x, z, r]]` removes the trees standing within r metres of a spot (the Fortress shed needed one). One stands in the field outside the fort on both Fortress and Minimal.

## Health and the dots over players' heads

Everyone has 32 health in the weapon system (`LIFE` in `range.js`; it was 40 until 2026-11-03, so 20% less), and damage saved in a browser from before is cut down to fit. The health circle over a player's head (blue full, red nearly gone) is the size of the letters of their name and shows only with the name, once your crosshair has rested on them a moment, fading in and out with it.

## Vehicles: the truck and the camera

The truck's default tuning is Austin's (`PRESETS.truck` in `vehicles.js`: 55 km/h top speed, 4460 kg, gentle suspension). The motorcycle tops out at 42 mph (`top: 70` km/h, and `BIKE_MAX` holds it there downhill too). Getting on is one button from any side: the front seat if nobody's riding it, the back seat once someone is. The rider starts in the seat view, looking down far enough that the handlebars sit across the bottom of the screen (`BIKE_PITCH`); V still swaps to the chase view and back.

- **Tyre marks**: a skidding wheel lays a black line on the ground, as wide as the tyre. They're drawn with the paint tool's spray in its black (`ART.skid`), half see-through (their own paint mesh, whose stencil darkens each pixel once however many of its dots overlap), so everyone sees them; each fades out and is gone 20 s after the wheel stops laying it (`SKID_TTL`). Every wheel marks when you brake hard on S or slide sideways; the back wheels mark on the handbrake (Space, or Brake on mobile), which locks them. Only the machine that runs the vehicle draws them (`tyreMarks` in `vehicles.js`).
- **Burnouts**: hold the handbrake and the gas together from a standstill. The vehicle stays put, the front wheels don't turn, and the back wheel(s) spin in a cloud of smoke laying a fat black streak. Let go of the handbrake with the gas still on and it launches, the back tyre(s) laying rubber for the next 3.5 m (`BURN_TRAIL`). The smoke and the spinning wheels show for everyone (the burnout rides in the vehicle's network state with the brake lights). The chase camera starts a little above and behind the vehicle (`CAM_PITCH` 0.25 rad, looking down about 22°) and stays wherever the mouse leaves it: it no longer swings back behind the vehicle after a second (V still switches between the chase and the seat views, each starting from its own default).

- **The truck is cover.** Its body stops bullets and sight lines, the bots' too (`TRUCK_ARMOR` and `armorRay` in `vehicles.js`; `castShot` and `losPts` in `index.html` ask it). The openings are the windshield, the two door windows (measured off the model: 2.42 to 2.78 m up) and the container's open back. In the cab you're covered below the window line, so a bot only ever sees your head (`VEH.inArmour` in `seenAt`). A passenger shoots out through the windows only, and someone in the back only out of the open end.
- **The back fills from the tailgate in**, so the first one aboard sits at the open end, where they can see out and shoot.
- **Seats aim where they look.** In a seat your shots go where the camera points, from your eyes. The cab's eyes sit higher than before (1.05 m above the seat), so you can see the road over the hood; the cars' too.
- **You can shoot from a bike**, from either view. Driving the truck or a car you still can't.

## Bots getting past each other

The bots' walking map doesn't know anyone is standing on it, so bots on one path used to pile up behind whoever stopped first (one fighting, one stuck at the closest spot to somewhere they can't reach), and body block kept them from walking through each other. Now (`avoidBots`, `ghostT` in `updateBot`, `bodyBlock`): a bot steps to the free side of anyone standing, slow or coming at it just ahead (only where there's room: not in a doorway or the tunnel); a bot held up for a moment by one of its own side walks through them for 2.5 s; and a bot cut off from the rest of the walking map for a few seconds (a pocket in a cliff it slid into) is put back on it (`FN.comp`). A bot that makes no headway for eight seconds is moved on along its path (`ai.jamT`), and nodes under a parked car, truck or bike are shut off for a couple of seconds (`markVehicles`) so paths go round it.

Paths also keep off steep banks: a node beside a slope too steep to stand on but not a wall (the cut bank on the inside of a road bend) costs extra in `fortPath` (`pen`, from `steepNear` in `buildFortNav`), because the shortest route cuts the corner onto the bank and the body is pushed back off it. Ten Midas bots spawned in clearing B used to stall one after another at the bend at about (20, 67) in the first ten seconds.
