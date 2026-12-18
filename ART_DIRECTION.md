# SEIS — ART DIRECTION SPEC

> Documento histórico del prototipo. Ver [rediseño por fases](docs/REDESIGN_PHASES.md) para la nueva dirección.

> **Purpose:** A concrete, WebGPU-implementable art direction for pushing SEIS toward a Sin City / graphic-novel comic look. This doc feeds **Phase 3 (lighting engine)** and **Phase 4 (visual polish)** from `HANDOFF.md` §14. It is a design doc — **no code is changed here.**
>
> **Current state (what I see in the shots):** white paper + black-ink contour lines (Sobel), El Traje as a solid-black hatted figure, blood red as the only color. It reads as a clean line-art noir *room* — but it reads like a **clinical architectural CAD drawing**, not an inked comic page. The bones are right. The ink is too clinical, the world has no shadow, and the two hero objects (revolver, El Traje) are crude procedural blocks.

---

## 0. The core diagnosis (read this first)

Looking at `A-spawn.png` and `C-combat.png`: every line is the **same weight**, the same crispness, and the whole frame is **evenly lit white**. That is exactly what makes it read as a CAD export and not as Frank Miller. Real inked comics and Sin City specifically live on **three axes the current render has flattened to zero:**

1. **Line weight variation** — silhouettes are fat, interior creases are thin, lines taper and swell. Current: uniform 1px Sobel.
2. **Big flat black mass** — Sin City is ~50% solid black by area, used as deliberate compositional shapes. Current: ~85% white, black reserved only for the figure. The white-dominant pass (correctly) fixed black-on-black, but **overcorrected into "everything is light, no shadow"** (HANDOFF §14d — the user's exact complaint).
3. **Tonal texture in the darks** — halftone dots and cross-hatching to carry midtones. Current: halftone was gated down to almost nothing to kill the "static" failure, leaving a tonal vacuum.

The whole spec below is about **re-introducing axes 2 and 3 as controlled compositional tools** (not global noise, which was the earlier failure mode), and **fixing axis 1 at the ink pass.**

**The governing principle:** *white dominant for the WORLD, black mass reserved for the FIGURE and for DELIBERATE SHADOW SHAPES.* Shadow is how we get the black back in without resurrecting black-on-black.

---

## 1. PRIORITY ORDER (what moves the needle most)

| # | Technique | Leverage | Phase |
|---|---|---|---|
| **P0** | **Chiaroscuro / cast-shadow shapes** (via lighting engine) | ⭐⭐⭐⭐⭐ The single biggest gap. Brings noir back. | 3 |
| **P0** | **Variable-width ink** (silhouette-fat, crease-thin, tapered) | ⭐⭐⭐⭐⭐ Turns CAD lines into inked lines. Cheap post-pass. | 4 |
| **P1** | **El Traje redesign** (fedora, white negative-space interior) | ⭐⭐⭐⭐ Hero object #1. Currently a blob with a UFO hat. | 4 |
| **P1** | **Revolver redesign** (real silhouette + ink interior) | ⭐⭐⭐⭐ Hero object #2, on screen 100% of the time. | 4 |
| **P2** | **Cross-hatching for shadow falloff** (not global dither) | ⭐⭐⭐ Carries the midtones the binary threshold throws away. | 4 |
| **P2** | **Ensure ALL geometry gets edged** (depth-discontinuity term) | ⭐⭐⭐ Fixes missing/broken far edges (HANDOFF §14c). | 4 |
| **P3** | **Paper grain + ink bleed** (tasteful, low) | ⭐⭐ Unifies the frame as a printed page. Easy to overdo. | 4 |
| **P3** | **Red color discipline** (restraint rules) | ⭐⭐ Already mostly right; codify it. | 4 |

Rationale: **shadow and ink quality are the two things a viewer reads first**, and both are currently at zero/clinical. The hero objects are the next read. Grain is a finishing varnish — do it last, do it light.

---

## 2. P0 — CHIAROSCURO / SHADOW (the biggest miss)

### What I see
`A-spawn.png` and `C-combat.png` are **flat-lit from everywhere**. There is no cast shadow, no figure shadow, no pool of darkness, no light shaft. The room is a bright technical drawing. The user: *"ya no hay sombra, todo es luz."* This is the #1 thing killing the noir.

### What Sin City actually does
Sin City is **not** evenly-lit line art. It is **high-key figures punched out of black voids**, OR **black silhouettes against blown-white**. The drama is the *boundary* between a solid-white zone and a solid-black zone, placed **compositionally** — a slash of shadow across a face, a doorway of pure black, a figure half-eaten by darkness with only a white edge surviving. **Darkness is a shape you draw on purpose**, not an absence of light.

### The trap to avoid (and how)
The earlier "black-on-black enemy lost" problem happened because *everything* could go black, so the figure fused with the environment. The fix is **not** "no black" (that's the current over-light state). The fix is: **black is a privileged, authored channel.** We already have the mechanism — the alpha `figMask` channel (HANDOFF §13, "máscara de negro privilegiado"). Extend that same idea to shadow:

- The **environment base** stays in the light band `[ENV_FLOOR .62 .. 1.0]` — never spontaneously solid black. Good, keep it.
- **Solid black enters the environment ONLY as a deliberate cast-shadow shape** computed by the lighting engine — and it is **always separated from the figure's black by a white ink gap** (the figure's rim/outline). So even when the figure stands *in* a shadow pool, its white contour keeps it legible. This is the single most important rule: **figure black and shadow black must never touch without a white line between them.**

### What the lighting engine (Phase 3) should DELIVER — artistically specified

The HANDOFF plans SDF ray-marched shadows. Here is what they must produce *as art*, not just as physics:

1. **One hard key light, low and raking.** A single strong directional/spot, low angle, so it throws **long dramatic shadows** down the corridor. Noir light is *hard and directional*, never soft fill. The ray-marched SDF gives crisp shadow edges — keep them crisp (small penumbra), that's the comic look. Long shadows also *draw lines across the floor for free* that reinforce the perspective the line-art is already selling well.

2. **The figure casts a real, readable shadow.** El Traje's shadow stretching across the white floor is pure Sin City menace and a gameplay tell (you can see him coming around a corner by his shadow). Render it as a **solid-black projected silhouette shape** on the floor/wall, with a soft 1px edge so it doesn't alias. This is high value — it adds black mass *and* narrative *and* threat-telegraphing in one stroke.

3. **Focal darkness / vignette of shadow, not of blur.** Reintroduce deep black in the **corners and depth** of the frame — the far end of the corridor should fall toward black, cover geometry should cast pooled shadow behind it. This is the "deep focal darkness" that was lost. Implement as: the lighting term, where unlit AND beyond a distance/occlusion threshold, is allowed to cross into the black band. Gate it so it forms **large connected masses** (a pool, a doorway), never high-frequency speckle.

4. **Light shafts / "god rays" as white shapes.** A single hard shaft of light cutting through the dark (from a window, a doorway, a hanging lamp) is a signature noir device. Implement cheaply as a **screen-space additive wedge** aligned to the key light, masked by depth — a bright white volumetric slab. It gives the frame a focal point and justifies where the white "paper" blow-out comes from.

5. **Blown highlights (clipped white).** Where the key light hits a surface straight on, let it **clip to pure paper-white with no line** — Sin City blows out highlights completely. This is the counterpart to the black pools: the composition becomes **white shape vs black shape** with the ink line living on the boundary.

### Artistic spec for the lighting, in one line
> *Deliver a single hard raking key that produces LONG crisp shadows, a readable figure-cast shadow, large connected pools of focal black at depth/behind cover, and at least one white light-shaft — such that any frame can be read as "white shapes and black shapes separated by ink lines," with the figure's black always ringed by white.*

### Implementation notes
- SDF scene (planes + boxes for cover/columns) → ray-march shadow from each shaded point toward the key light; `shadow = 0/1` hard, or 1-tap soft for a ~1px penumbra. You already proved `textureSampleCompareLevel` works in Dawn (HANDOFF) — the SDF approach sidesteps shadow-map uniform-control-flow issues entirely.
- Keep **two luminance remap bands** as you do now (`bwEnv`, `bwFig`), but add a **third authored input to `bwEnv`: the shadow term**, which can pull env luminance below `ENV_FLOOR` into the black band *only* where the shadow mask says so. Dilate/erode the shadow mask by ~2px to force connected masses and kill speckle.
- Figure cast shadow: project El Traje's silhouette along the key-light direction onto the floor/wall SDF; composite as black under the ink pass. Cheapest version: a soft-edged dark quad/blob decal anchored at his feet, stretched along light dir — ship that first, upgrade to true projection later.

---

## 3. P0 — INK LINEWORK (CAD lines → hand-inked lines)

### What I see
The Sobel contour is doing real work — the user confirmed "the border/contour lines add a lot of comic feeling." But in `A-spawn`/`C-combat` every line is **identical weight and perfectly even** — the dead giveaway of a filter, not a pen. Also, far/thin geometry drops edges (HANDOFF §14c), and interior detail lines are the same weight as silhouettes, which flattens depth.

### What makes ink read as *hand-inked* (the four moves)

1. **Variable width by edge type.** The single highest-impact ink change.
   - **Silhouette / occluding edges** (object against farther background — big depth discontinuity) → **FAT** line (3–5px).
   - **Interior creases / surface folds** (normal discontinuity, small depth step) → **THIN** line (1–1.5px).
   - This is the classic comic rule: *silhouettes are bold, interior detail is delicate.* It instantly reads as drawn, not filtered, and it **restores depth** (fat outer edges pop objects forward).
   - **Implementation:** run **two edge detectors** on the G-buffer: a **depth-discontinuity Sobel** (→ silhouette, large depth delta = thicker, scale line width by `smoothstep` of depth-delta magnitude) and a **normal-discontinuity Sobel** (→ creases, always thin). Composite: `ink = max(silhouetteLine, creaseLine)`. Width via a small dilation whose radius is driven by the depth-delta term.

2. **Weight variation along a line (swell & taper).** A pen line is thick where it presses, thin where it lifts. Fake it: **modulate line width by a low-frequency noise sampled along screen space**, OR by the dot product of the edge direction with the key-light direction (edges facing away from light ink heavier — this is how inkers add weight). Even ±30% width wobble kills the clinical evenness.

3. **Taper at line ends.** Where an edge fades (grazing silhouette, edge running to a vanishing point), **ramp the line alpha/width to zero** instead of cutting it hard. Use the edge-confidence value from the Sobel (magnitude) to drive alpha — low-confidence tail = thin, fading. This is visible in good inking as the "whisker" at the end of a stroke.

4. **Edge roughening / jitter (ink wobble).** Perfectly straight lines read as vector art. Perturb the edge-sample position by a **tiny domain-warp** (sample a 2-channel value noise, offset UV by ~0.5–1.5px before the Sobel). This gives lines a subtle organic waver — the "drawn by a human hand" tell. **Keep it small** — this is seasoning, over-warping = sloppy.

### Ensure ALL geometry gets edged (HANDOFF §14c)
The missing far edges are a **threshold problem**: thin/distant geometry produces a weak Sobel response that falls under `EDGE_THRESH`. Fix:
- Drive edges primarily off the **depth buffer discontinuity**, not the shaded luminance (luminance-based Sobel misses low-contrast same-tone-on-same-tone boundaries — which is why distant white-on-white geometry loses its outline).
- Add a **normal-buffer discontinuity** term so creases between two same-depth, same-tone faces (e.g. a box corner facing you) still get a line.
- `ink = max(depthEdge, normalEdge, lumaEdge)`. With depth+normal edges, **every silhouette and every crease gets a guaranteed line regardless of tone.** This alone fixes "missing contours."

### The "clinical vs hand-inked" summary
> CAD look = uniform width + perfect straightness + luma-only edges. Inked look = width varies by edge type (fat silhouette / thin crease) + swell-and-taper + slight organic wobble + depth/normal-driven so nothing drops out.

---

## 4. P1 — EL TRAJE (the figure)

### What I see
`F-combat-front.png`: El Traje is a **solid black blob** with a **flat wide disc for a hat (the "UFO" problem, HANDOFF §14a)**. It's a mass, not a figure. It has no internal detail, so it reads as a cardboard cutout, not a man in a suit with menace.

### How Sin City renders a figure
A Sin City figure is **bold black mass carved by WHITE negative space.** It is NOT a flat fill. The silhouette is strong and readable, but *inside* the black, white marks define the form: the white edge of a lapel, the white line separating arm from torso, a white highlight down the coat, the white band of a hat brim, white where light rakes a cheekbone. **The white interior marks ARE the drawing.** Without them it's a blob (exactly the current state).

### Concrete spec for El Traje

**Silhouette (fix the blob):**
- **Real fedora**, not a disc: a *tapered crown* (trapezoid, pinched at top) + a *brim that dips front and back* (not a flat ring). The brim should **break the head silhouette asymmetrically** — a fedora reads from its lopsided brim shadow. Model as crown cylinder-cone + a saddle-shaped brim. This is HANDOFF §14a's "fedora real."
- **Coat shoulders broad, tapering to a narrower waist** — the heavyweight silhouette. Long coat flaring slightly at the hem. Shoulders are the widest point; that's the menace.
- **Keep the whole thing the privileged solid black** (it already is), **always ringed by the white rim/outline** so it survives any background (this is working in `F-combat-front`).

**Internal white negative-space marks (the missing piece — turns blob → figure):**
- A **white vertical break** where the coat's front edge / lapel line falls — splits the torso mass so you read a man, not a slab.
- A **white under-brim line** separating hat from face/shoulders.
- **White rim-light down ONE side** (the key-light side) of the coat and hat — a thin white band where the hard key grazes the silhouette. This is the single most Sin-City move for a figure: *black mass, white rim, void interior.*
- Optionally a **white glint for the eyes under the brim** — two tiny white marks in the black face. Enormous menace-per-pixel.
- **Implementation:** since the figure is already a separate material with its own `bwFig` band, compute these white marks in the **figure shader**: rim = `pow(1 - dot(N, V), p)` masked to the key-light-facing side; interior breaks = a small set of **procedural white strokes** placed in the figure's local UV/object space (lapel line, brim line) — essentially hand-authored white decals baked into the figure material. Do NOT apply halftone to the figure (HANDOFF already learned this reads as speckle) — the figure is **pure black + pure white marks only.**

**Combat pose legibility (HANDOFF §14e):** when crouched behind cover, the **fedora brim + shoulder line must still clear the cover silhouette**, and the **white rim must be strongest on the exposed edge**. The figure-cast shadow (§2) also telegraphs his position before he's even visible.

---

## 5. P1 — THE REVOLVER (first-person)

### What I see
`F-combat-front` / `E-gun`: the revolver is a **crude boxy procedural block** — a black rectangle and a white rectangle with **aliased, blocky outline** (HANDOFF §14b). It has zero ink character and no sense of weight. It's on screen 100% of the time, so this is extremely high leverage.

### How to give it comic weight and ink character
A comic revolver is **a bold black silhouette with confident interior ink lines** describing the cylinder, frame, hammer, and the raking highlight down the barrel. It should feel *heavy* — fat bottom, the cylinder a strong circle, the barrel a long dark bar.

**Silhouette (fix the box):**
- Real revolver proportions: **long barrel bar**, a **fat round cylinder** (the drum — this is literally the game's core mechanic, it must read), a **curved grip** angling down-back, a **hammer spur** at the back. Even low-poly, these four shapes make it unmistakably a revolver instead of a block.
- **Held low-and-right**, canted, so it frames the lower-right of the screen like a classic FPS iron-sight-ready pose — and so recoil (barrel rises, HANDOFF core feel) is visible against the frame.

**Ink character:**
- **Bold black outer silhouette** (fattest ink line in the frame — it's the closest object; silhouette-width ink from §3 handles this automatically if driven by depth-discontinuity, since the gun is nearest camera = largest depth delta to background).
- **Interior white/black ink lines**: the **cylinder as a strong circle** with chamber divisions (6 marks — reinforces "seis"), the **frame line**, the **trigger guard loop**, a **white raking highlight down the top of the barrel** (one hard white stroke = instant metal + weight).
- **The cylinder is the hero detail.** During the active reload (the whole game's mechanic), the cylinder swings out — render it with clear chamber circles, and the loaded/empty chambers as **filled vs empty marks** (a loaded round = small black dot in a chamber circle). This doubles as the reload UI *in-world*, pure comic.
- **Muzzle flash** (HANDOFF §14e wants it): a **white hard-edged star-burst shape** on fire — a few bold white spikes, 1–2 frames, pure Sin City "action mark." Blood is the only color, so the flash is **white**, not orange.

**Implementation:** rebuild the gun mesh from a few primitives (cylinder for drum, boxes for barrel/frame, angled box for grip, small box for hammer). The dedicated gun pass (already exists, drawn after post with inverted-hull white outline — HANDOFF) stays; just feed it real geometry + a handful of **authored interior ink strokes** (object-space white/black line decals) and the depth-driven variable-width ink from §3 will give it the bold outer line for free. Fix the aliasing by rendering the gun pass at full res with the smooth variable-width ink rather than the current blocky inverted-hull.

---

## 6. P2 — HALFTONE & CROSS-HATCHING (tonal accents, not global dither)

### What I see / the earlier failure
Halftone was applied **globally over every surface** → read as "static/zebra noise" (HANDOFF §13, the big failure), so it was gated down to near-nothing. Now the midtones are **gone** — a binary threshold throws away all the tones between white and black, which is part of why the world feels flat. The lesson: **halftone/hatching is a DELIBERATE TONAL FILL for specific shadow zones, never a global screen overlay.**

### Where and how to use them

**Use halftone/hatching ONLY in the shadow-falloff band** — the transition zone between full-white (lit) and full-black (shadow). That midtone band is exactly where comics use tone to avoid a hard binary edge. Everywhere else stays flat white or flat black.

- **Gate the tone to `[shadow-falloff]` only:** compute the lighting term; where `lit` is in the mid band (e.g. `0.35 < lit < 0.65`), fill with tone; outside that band, flat. So flat-white lit surfaces and flat-black shadow pools stay clean (fixing the "static everywhere" problem), and tone appears only as the *edge of a shadow*.

**Cross-hatch vs dots — use both, for different jobs:**
- **Halftone dots** → smooth gradient falloff, curved surfaces, the "printed" midtone. Dot **size ramps with darkness** (bigger dots = darker), classic newsprint. Best for **broad shadow gradients** (a wall falling into shadow).
- **Cross-hatching** (parallel line sets, crossed for darker) → **angular shadow, the underside of forms, carved shadow on the figure's surroundings**. More "pen-and-ink graphic novel" than "printed dots." Density ramps: single hatch (light) → cross-hatch (medium) → dense cross-hatch (dark) → solid black. Best for **directional shadow on planar surfaces** (a shadow climbing a wall).
- **SEIS recommendation:** lead with **cross-hatching** for the primary shadow-falloff (it's more Frank Miller / graphic-novel; dots read more pop-art/Lichtenstein). Reserve **halftone dots** as an occasional accent on large soft gradients (floor fading to depth). Keep **the figure free of both** (pure black + white marks only — already learned).

### Implementation
- Screen-space, in the ink/post pass, **masked by the lighting mid-band**: `toneMask = smoothstep(lo1,lo2,lit)*(1-smoothstep(hi1,hi2,lit))`.
- Cross-hatch = threshold a set of rotated sine/stripe fields (`sin(dot(uv, dir1)*freq)`, plus a second `dir2` for cross) against the local darkness; density = darkness. Two or three line-sets at 0°, 45°, 90°.
- **Anti-alias before threshold** (HANDOFF already added a 9-tap pre-blur — reuse it) so hatching doesn't shimmer.
- **Lock hatching to screen space OR to world space, consciously:** screen-space = stable "printed page" feel (recommended, more comic); world-space = more "material" but swims under camera motion. Pick screen-space for the page look.

---

## 7. P3 — GRAIN, PAPER & INK BLEED (the user asked)

### My recommendation: YES, but subtle, and three distinct layers — not one "noise" slider.

The earlier grain failure (HANDOFF §13) was **per-pixel grain in the world shader** stacking with halftone → read as high-frequency static. Grain done right is a **final full-frame varnish**, applied **after** everything, **low amplitude**, and **structured** (it has a texture, not just noise). Three layers, in order of value:

1. **Paper-fiber texture (highest value, most "comic").**
   - A **low-contrast, low-frequency** fibrous texture multiplied over the white areas, so the "paper" isn't a dead digital #FFFFFF — it has the faint tooth of newsprint/cartridge paper. This is what makes it read as a **printed page** rather than a screen.
   - Amount: **very subtle** — luminance variation of only ~2–4% in the whites. You should feel it, not see it.
   - Implementation: screen-space, a 2-octave value-noise (or a baked paper tile) multiplied into the final luminance, **strongest in white areas, fading out in blacks** (paper tooth shows in light, ink covers it in dark). Static (doesn't crawl frame-to-frame) — a *crawling* paper texture instantly breaks the illusion.

2. **Print/film grain (medium value).**
   - A fine, **monochrome, slightly animated** grain over the whole frame for the "printed/photographed" feel. This is the classic noir film-grain.
   - Amount: **low** — the current `GRAIN_AMOUNT .045` is a reasonable ceiling; keep it there or slightly lower. The key is it must be **fine (near pixel-scale) and even**, NOT the chunky structured noise that halftone was mistaken for.
   - Character: **uniform luminance grain, animated** (changes each frame, unlike the static paper) — subtle life. Reduce its amplitude in the pure blacks (grain in ink reads as sloppy) and pure whites (keep whites clean-ish, let the paper fiber own the whites).
   - **Keep it from reading as "noise":** fine + low-amplitude + don't stack it on top of halftone (they must occupy different frequency bands and different zones). Grain = global low-amp; halftone = local mid-band accent. That separation is what failed before.

3. **Ink bleed / edge roughening (accent).**
   - Where ink lines meet paper, a real pen **bleeds** slightly into the fiber. Fake it by **feathering the ink alpha outward ~1px with a noisy, non-uniform falloff** (the domain-warp from §3.4 already gives this). Also allow occasional **tiny ink "pools"** at line intersections (where an inker's pen lingers — corners get a bit heavier). This is the difference between "printed sticker" edges and "ink on paper" edges.
   - Amount: barely-there. It's the §3.4 edge-wobble doing double duty.

### The tasteful-vs-gimmicky line
> **Tasteful:** paper fiber you feel but can't point to, fine even film grain at ≤4%, ink that bleeds 1px into the page. All of it *unifies* the frame as one printed artifact.
> **Gimmicky (the failure mode):** grain you can count the dots of, grain that stacks with halftone into zebra static, crawling paper, heavy vignette, "old film scratches/dust." **Avoid all of those.** If a reviewer says "noise," you've overdone it — pull back until it's subliminal.

---

## 8. P3 — COLOR DISCIPLINE (red is the only color)

### What I see
`E-gun.png` shows a red blood smudge surviving the post — good, the chroma-gate works. The discipline is already mostly correct (blood only, from flesh — HANDOFF §13).

### Rules to codify for max impact
- **Red is EARNED, never ambient.** It only exists where violence happened. No red UI, no red accents, no red lighting. (HANDOFF already enforces flesh-only blood — hold that line.)
- **Red against WHITE is the money shot.** Sin City's selective color pops hardest on blown-white paper — a red splash on a white wall/floor is the image. The white-dominant world is *perfect* for this; lean into blood landing on white planes.
- **Red against BLACK = glowing menace.** Blood on the figure's black coat, or in a shadow pool, should **keep its saturation and read as a dark wet glow** — don't let the ink pass crush it to black. (The `BLOOD_FLOOR` already protects this; make sure it survives *inside* the new shadow pools from §2.)
- **Saturation, not brightness.** Keep blood a **deep, slightly desaturated crimson** (arterial, not candy-apple). Pure #FF0000 reads cartoonish; a dark blood-red reads menace. One hue, used at one or two values (fresh = brighter, dried/pooled = darker).
- **The accumulation arc (core design, HANDOFF §5):** the room starts pure white/black. By the end of a fight it should be **spattered red** — the red *area* grows over the encounter. That rising red-to-monochrome ratio is the emotional payoff. Make sure decals persist and **layer/darken where they overlap** (fresh red over dried red = deeper red), so a heavy fight visibly stains more.
- **One exception to consider (optional):** the **muzzle flash stays WHITE** (§5), not orange — preserving "red = blood only." A white flash on the dark frame is more graphic and keeps the color rule pure.

---

## 9. REFERENCE TOUCHSTONES — specific Sin City devices & fit for SEIS

| Device | What it is | Fit for SEIS |
|---|---|---|
| **White-on-black inversion** | Figures/scenes rendered as white line on solid black (negated panels) | ⭐⭐⭐ **Use for the figure's rim & interior** (white marks on black mass, §4) and for **focal shadow pools** where a white-edged object sits in black. Don't invert the whole world (kills the paper look) — use it *locally* at the figure and in deep shadow. |
| **Blown-white + ink silhouette** | Figures as black silhouettes against overexposed white | ⭐⭐⭐⭐ **This IS SEIS's current world + the plan.** Lean in: blow highlights to pure paper, let the figure/cover read as silhouette. |
| **Selective color (red)** | One color in a B&W frame | ⭐⭐⭐⭐⭐ **Core already.** §8. |
| **Rain as white streaks** | Vertical white diagonal streaks over dark | ⭐⭐⭐ Great noir texture *if* there's an exterior/dark scene — screen-space white diagonal streak shader, cheap. Lower priority (interior corridor), but a **high-impact mood option** for a darker section. Also doubles as a motion/action texture. |
| **Hard raking light / long shadows** | Low key light throwing long black shadows | ⭐⭐⭐⭐⭐ **The §2 lighting spec.** The most important borrowed device. |
| **Light shaft / spotlight pool** | A hard cone/shaft of white in darkness | ⭐⭐⭐⭐ §2.4. Gives focal composition + justifies the white. |
| **Action marks** (white impact stars, speed lines) | Bold graphic marks for hits/gunfire | ⭐⭐⭐ Muzzle flash (§5), bullet-impact white star-bursts on environment (HANDOFF's gray env-impacts could become white comic "action stars"), speed streaks on fast motion. Pure comic punctuation. |
| **Eyes-only face** | A black face with just two white eye glints | ⭐⭐⭐ El Traje under the fedora brim (§4). Enormous menace, trivial cost. |
| **Heavy spotting (black shapes)** | Large authored black areas for composition | ⭐⭐⭐⭐ The §2 "black as deliberate shape" principle. |

---

## 10. QUICK WINS vs BIGGER BETS

### Quick wins (cheap, high-impact, do these first — mostly Phase 4 post-pass work)
- **Variable-width ink** (fat silhouette / thin crease) via depth+normal Sobel — the single biggest "comic" upgrade for the least code. Also fixes missing edges (§3).
- **Edge wobble + 1px ink bleed** — turns CAD lines into pen lines. Tiny domain-warp. (§3.4, §7.3)
- **El Traje white interior marks + rim + eye glints** — turns the blob into a figure *without* new lighting. Authored white strokes in the figure shader. (§4)
- **Real fedora + real revolver silhouette** — mesh fixes, no new render tech. (§4, §5)
- **Figure-cast shadow blob** (soft dark quad stretched along a fixed light dir) — fakes the single most important noir element *before* the full lighting engine ships. (§2.2)
- **Cross-hatch gated to the shadow-falloff band** — brings midtones back, kills binary flatness, without global static. (§6)
- **Paper-fiber + fine film grain as a final varnish** at low amplitude. (§7)
- **White muzzle flash + white impact action-stars.** (§5, §9)

### Bigger bets (Phase 3 lighting engine — the structural win)
- **SDF ray-marched hard key light** with long crisp shadows, focal black pools at depth, and a white light-shaft. This is what *actually* brings chiaroscuro back and is the biggest single leap toward Sin City — but it's the heavy lift. (§2)
- **True projected figure-cast shadow** (upgrade from the fake blob). (§2.2)
- **Shadow term wired into the `bwEnv` band** so authored black pools can enter the white-dominant world *safely* (always separated from figure black by the white ink gap). This is the rule that lets us have dramatic darkness AND never lose the enemy. (§2)

---

## 11. THE ONE-PARAGRAPH BRIEF (for whoever implements)

> Keep the world white-dominant with ink contours — that part is working. Now: **(1)** make the ink **variable-width** (fat on silhouettes, thin on creases, slight wobble + 1px bleed) and drive it off **depth+normal discontinuity** so nothing drops its outline. **(2)** Bring **shadow back as authored black SHAPES** — one hard raking key throwing long crisp shadows, a figure-cast shadow, focal black pools at depth, a white light-shaft — with the ironclad rule that **figure-black and shadow-black never touch without a white line between them.** **(3)** Rebuild the two hero objects: **El Traje** = black mass + real fedora + WHITE negative-space interior (lapel line, under-brim line, rim-light, eye glints); **revolver** = real silhouette (barrel/cylinder/grip/hammer) with bold outer ink + interior strokes + white barrel highlight + white muzzle flash. **(4)** Use **cross-hatching only in the shadow-falloff midband**, not globally. **(5)** Finish with **subtle paper-fiber + fine film grain** as a final varnish. **(6)** Hold the line on **red = blood only, earned, deep crimson, popping on white.** Quick wins are all the post/mesh work in Phase 4; the big bet is the Phase 3 SDF lighting that makes the shadow real.
