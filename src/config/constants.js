/* ---------------------------------------------------------------------------
   TUNING CONSTANTS  — grouped up top so feel is easy to tweak.
   ------------------------------------------------------------------------ */
export const T = {
  /* --- movement / weight --- */
  MOVE_ACCEL        : 64.0,   // ground accel (u/s^2) — how fast you reach speed
  MOVE_MAX          : 5.2,    // walk top speed (u/s)
  SPRINT_MAX        : 8.0,    // sprint top speed
  GROUND_FRICTION   : 10.0,   // deceleration when no input (higher = snappier stop)
  AIR_ACCEL         : 10.0,   // weak air control (keeps it grounded, not floaty)
  GRAVITY           : 24.0,   // strong gravity = heavy fall, no moon-jumps
  JUMP_VEL          : 7.2,
  EYE_HEIGHT        : 1.68,
  CROUCH_NONE       : 0,      // (reserved)
  /* --- camera weight (bob / sway / landing) --- */
  // HEAVY, not bouncy: low frequency, tiny vertical, a slow lateral weight-sway.
  // Vertical bob is nearly killed (was 0.055 -> perky Minecraft bounce). The read
  // of motion comes from a low-freq horizontal sway (shifting weight foot-to-foot)
  // and the real LANDING impact, not a vertical pogo. TUNABLE in the final pass.
  BOB_FREQ          : 1.15,   // steps-per-second feel — LOW = heavy, deliberate gait
  BOB_AMP_V         : 0.008,  // vertical head bob amplitude — nearly flat (was 0.055)
  BOB_AMP_H         : 0.028,  // horizontal weight-sway amplitude (the main motion read)
  LOOK_SWAY         : 0.9,    // how much the weapon lags behind look (inertia)
  LAND_KICK         : 0.22,   // camera dip on landing (the ONE real vertical impact)
  MOUSE_SENS        : 0.0022,
  /* --- revolver --- */
  FIRE_COOLDOWN     : 0.62,   // s between shots — slow, deliberate, un-spammable
  RECOIL_PITCH      : 0.17,   // radians the camera kicks UP per shot
  RECOIL_YAW        : 0.028,  // small random horizontal kick
  RECOIL_RECOVER    : 7.0,    // how fast the camera settles back (lower = heavier)
  WEAPON_RISE       : 0.13,   // how far the gun model rises on shot (must settle)
  WEAPON_SETTLE     : 6.0,    // weapon settle speed
  DAMAGE            : 60,     // per hit (dummy just soaks it, scaffold)
  BULLET_RANGE      : 120.0,
  /* --- THE RELOAD (the heart) --- */
  RL_SWEEP_TIME     : 0.70,   // s for the marker to sweep one chamber's arc
  RL_SWEET_CENTER   : 0.76,   // sweet-spot center along the sweep (0..1)
  RL_SWEET_WIDTH    : 0.14,   // half-width of the PERFECT window (0..1 of sweep)
  RL_TOLERANCE      : 0.30,   // half-width of the "within tolerance" window
  RL_PERFECT_CHAIN  : 0.085,  // s seat delay on a PERFECT hit (fast flow)
  RL_SEAT_DELAY     : 0.28,   // s seat delay on a tolerance hit (slower)
  RL_JAM_PENALTY    : 0.55,   // s lost on a MISS before you may retry the chamber
  RL_OPEN_TIME      : 0.22,   // s to swing the cylinder out
  RL_CLOSE_TIME     : 0.18,   // s to snap it shut
  /* --- blood / world --- */
  BLOOD_MAX         : 512,    // max persistent decals (ring buffer)
  BLOOD_PER_HIT_DUMMY : 14,   // splatter count on a dummy/Traje hit
  BLOOD_PER_HIT_WALL  : 5,
  SPARK_MAX         : 256,    // transient impact particles

  /* --- EL TRAJE : the one mirror enemy (hitscan, cover, reads your reload) --- */
  // Combat symmetry: 2-3 hits kill either side.
  PLAYER_HP         : 3,      // player survives this many Traje hits (2-3)
  TRAJE_HP          : 3,      // Traje dies to this many player hits (clear 2-3 — TUNABLE)
  TRAJE_FLINCH_TIME : 0.26,   // s of visible stagger/flinch when El Traje is hit (feedback)
  TRAJE_DMG         : 1,      // damage El Traje deals per hit (in HP units)
  // Peek / fire rhythm (ms -> stored in seconds). These own the "human reaction"
  // feel: how long it exposes before firing, and how long between peeks.
  AI_PEEK_TIME      : 0.34,   // s the silhouette stays leaned out & vulnerable (the TELL window) ~250-400ms
  AI_PEEK_LEAN      : 0.14,   // s to lean out (telegraph) before the expose window opens
  AI_PEEK_COOLDOWN  : 1.6,    // s hidden behind cover between peeks (cautious baseline)
  AI_REPOSITION_TIME: 0.9,    // s spent moving between cover slots
  AI_REACTION       : 0.22,   // s after exposing before it can fire (readable reaction delay)
  AI_FIRE_COOLDOWN  : 0.55,   // s between its shots while exposed
  AI_ACCURACY       : 0.72,   // base hit chance per shot when it has LOS (0..1)
  // Reload-punish aggression: the heart. When player is reloading/empty these
  // multipliers kick in to shrink cooldowns and sharpen accuracy — it GOES for you.
  AI_AGGRO_PEEK_MULT: 0.35,   // peek cooldown multiplier when aggressive (shorter wait)
  AI_AGGRO_REACT_MULT:0.5,    // reaction-delay multiplier when aggressive (faster trigger)
  AI_AGGRO_ACC_BONUS: 0.18,   // added accuracy when punishing your reload
  AI_AGGRO_PEEK_LONGER:1.5,   // peek-time multiplier when aggressive (exposes longer to press)
  AI_MOVE_SPEED     : 3.4,    // u/s reposition move speed
  AI_LEAN_DIST      : 0.65,   // how far it leans out of cover to expose (world units)
  TRAJE_START_Z     : 34.0,   // where El Traje begins the encounter (down the alley)
  BLOOD_PER_HIT_TRAJE : 16,

  /* --- SHADOW = STEALTH (exposure mechanic, layered ON TOP of the base AI) ---
     Being in shadow hides you; being in light exposes you. Each frame we read
     litLevel() at the player's chest (0=hidden, 1=fully lit) and at El Traje's
     chest, and use those exposures to modulate detection + effective accuracy.
     These are the TUNABLE knobs — they NEVER touch the base AI_* timing above
     (AI_PEEK_TIME / AI_REACTION / AI_AGGRO_*), only scale the shadow modifier. */
  STEALTH_CHEST_Y        : 1.40,  // player chest sample height for exposure (y world units)
  STEALTH_ACCURACY_MIN   : 0.22,  // El Traje's accuracy MULTIPLIER floor vs a fully-hidden player
                                   // (shadow cuts his hit chance toward this, never to 0 — still a threat).
  STEALTH_DETECT_MIN     : 0.30,  // acquisition-chance floor vs a fully-hidden player: even hidden, he
                                   // sometimes still acquires & fires (shadow is cover, not invisibility).
  STEALTH_EXPOSE_GAMMA   : 1.6,   // >1 => you must be WELL into the light before you're fully exposed
                                   // (a toe in the shadow already helps). Shapes the hide curve.
  // (El Traje's OWN visual stealth tells — rim/cast-shadow dimming floors — live in
  //  the ART block below, since they're consumed by the world/outline SHADERS.)
};

/* ---------------------------------------------------------------------------
   ART DIRECTION — "PAPEL BLANCO / TINTA NEGRA" (white paper, black ink).
   The world reads PREDOMINANTLY WHITE (bright paper / overexposed); all form,
   shade and detail is solid BLACK INK. The image is bimodal and extreme —
   near-pure white and near-pure black, almost no muddy midtone gray. Blood red
   is the ONLY color and must survive untouched. These are the knobs the final
   art-director/tuning pass will adjust. Grouped here on purpose.
   ------------------------------------------------------------------------ */
export const ART = {
  // --- tonal model (world fragment shader): invert toward white, go bimodal ---
  WHITE_POINT   : 0.52,   // scene luminance at/above this blows out to pure white (1.0)
  BLACK_POINT   : 0.30,   // scene luminance at/below this crushes to solid ink (0.0)
  AMBIENT       : 0.28,   // paper floor — moderate: lit faces white, away faces fall to ink
  ENV_FLOOR     : 0.62,   // environment minimum luminance — shaded env faces stop HERE (light gray paper), never crush to black. Form via sobel contour, not black fills.
  INK_GUARD     : 0.015,  // tiny anti-fully-flat guard (keeps a sliver of ink alive)
  PAPER_GUARD   : 0.985,  // tiny guard on the bright end (keeps a sliver of paper alive)
  RIM_STRENGTH  : 0.95,   // white rim/outline strength where figure meets dark (fig-ground)
  RIM_POWER     : 3.0,    // rim falloff exponent (higher = thinner rim)
  // --- SHADOW = STEALTH visual tells (consumed by world.js / trajeOutline.js) ---
  // When El Traje is in shadow his body-rim dims so he's harder to pre-spot — but
  // NEVER to zero (the outline shell always carries a paper-white silhouette above
  // the ink threshold, so the enemy is never lost — IRONCLAD).
  STEALTH_ENEMY_RIM_MIN : 0.55,  // El Traje body-rim strength multiplier floor when he's fully in shadow (>0 always).
  // --- post-process (fullscreen ink pass) ---
  INK_THRESHOLD : 0.50,   // luminance split: above -> white paper, below -> black ink
  INK_BAND_WIDTH: 0.030,  // half-width of the halftone-dithered transition band around T (NARROW)
  HALFTONE_SCALE: 90.0,   // screen-space dot frequency (dots per ~screen height). chunky print dots
  GRAIN_AMOUNT  : 0.015,  // film/print grain amplitude (very low). frame-driven, deterministic
  // --- ink contour (sobel edge pass in post) ---
  EDGE_STRENGTH : 1.0,    // how strongly contour edges paint solid black ink
  EDGE_THRESH   : 0.16,   // luminance-gradient magnitude above which a black contour is drawn (lowered: env lum band is compressed to [ENV_FLOOR..1], so seams have gentler gradients)
  EDGE_SOFT     : 0.10,   // softness of the edge threshold (smoothstep width)
  // --- blood-preservation (route red AROUND the black/white threshold) ---
  CHROMA_GATE   : 0.085,  // min (R - max(G,B)) chroma to be treated as BLOOD (kept red)
  BLOOD_FLOOR   : 0.03,   // clamp so detected blood never crushes fully to black

  // =========================================================================
  // LIGHTING ENGINE (P0 — CHIAROSCURO). SDF ray-marched hard MOTIVATED key light.
  // The light is now a REAL POSITIONED SOURCE: a bright blown-white emitter hung
  // LOW at the FAR END of the corridor (an end-of-alley doorway/window glare — see
  // the visible fixture built in src/main.js, matId 6). Each shaded ENVIRONMENT
  // point marches a ray toward the light's actual POSITION through an SDF of the
  // alley (cover boxes + El Traje as a dynamic box). Because every caster shadows
  // AWAY FROM THE ONE SOURCE, the shadows now RADIATE coherently from the visible
  // light instead of reading as arbitrary parallel streaks: pillars, cover and El
  // Traje all throw their shadow back toward the camera (the light is down-alley).
  // The source sits LOW (small KEY_POS_Y) so the shadows stay LONG and raking.
  // A blocked ray => the point is in cast shadow; shadowed + deep/occluded points
  // are ALLOWED to dip env luminance below ENV_FLOOR into authored BLACK pools.
  // The IRONCLAD rule holds structurally: shadow-black lives ONLY in the env
  // register (figMask=0); El Traje's white outline shell always rings his black.
  // =========================================================================
  // THE MOTIVATED KEY: a positioned point/spot. Shadows march toward THIS point,
  // so they demonstrably radiate from the visible far-end fixture. (This is now
  // LIGHTS[last] — the dominant HERO doorway — kept as named constants because the
  // shadow-map DIR + El Traje figure diffuse are still derived from it.)
  KEY_POS_X     :  0.0,   // far-end fixture, centered on the alley spine.
  KEY_POS_Y     :  2.4,   // LOW (chest/door height) => long raking shadows toward camera.
  KEY_POS_Z     : 57.5,   // far end of the corridor (back wall ~z=60) — the source.

  // =========================================================================
  // MULTI-LIGHT RIG (LIGHTING-AS-LEVEL-DESIGN). The single far key left the whole
  // near-camera floor in a black "blanket" (occluded from the ONE source). The fix
  // is AUTHORED lighting: several placed point lights of SHORTER RANGE spaced down
  // the corridor so the navigable floor stays lit WHITE in most places, and shadow
  // becomes a deliberate SHAPE only where geometry occludes ALL nearby in-range
  // lights. A surface is lit if ANY in-range light reaches it unoccluded (SDF march
  // per contributing light). Each light casts HARD shadows (SHADOW_K penumbra) so
  // pools read as clean dramatic shapes, not soft mush.
  //
  // Each light = [x, y, z, range]. range = falloff radius (beyond it the light
  // contributes nothing, so it is never marched => bounded cost). Lights are placed
  // at ceiling height (y~7, below the 8.2 beams) BETWEEN cover columns so they don't
  // self-occlude. The LAST light is the LOW far-end HERO doorway: long range + low y
  // => it still throws the long raking hero shadows (El Traje's cast shadow) the
  // design loves. The near light at z~2 is the BLANKET-KILLER (keeps spawn white).
  // CPU litLevel() in src/main.js mirrors this EXACT array + SDF for the stealth pass.
  LIGHTS : [
    //  x,     y,    z,   range
    // FILLS (L0–L3) are DELIBERATELY SHORT-RANGE local puddles now: each lights
    // only the floor around its own column so the navigable path stays readable,
    // but the GAPS between them (and the deep floor NO fill reaches) fall to real
    // black pools — the places the Stage-2 player hides. Dimmer+shorter than the
    // previous washed-out pass (was 16–18u) so they never blanket the whole floor.
    [  0.0,  6.6,   2.0, 11.5 ],  // L0 — near-spawn fill (kills the black blanket ONLY at spawn)
    [  2.6,  6.8,  15.0, 10.5 ],  // L1 — corridor fill (right), between cover @8/@13
    [ -2.6,  6.8,  26.0, 10.5 ],  // L2 — corridor fill (left), mid-alley
    [  2.6,  6.8,  38.0, 10.5 ],  // L3 — corridor fill (right), deep
    [  0.0,  2.4,  57.5, 50.0 ],  // L4 — HERO far doorway (LOW, long range: raking shadows — DOMINANT)
  ],
  LIGHT_RANGE_SOFT : 0.30,  // fraction of range over which the light fades out (soft edge of the pool, not the shadow).
  HERO_LIGHT_IDX   : 4,     // index of the dominant hero light (drives the long shadows; others are fill).
  // Legacy DIRECTION knobs: kept so the shadow-MAP matrix + figure diffuse have a
  // sane global key direction. Derived to POINT FROM the far fixture back toward
  // the alley body (normalize(sceneCenter - KEY_POS)) so the shadow map AGREES with
  // the positioned SDF key instead of fighting it. (FROM light TO scene.)
  KEY_DIR_X     :  0.0,   // centered: no lateral bias.
  KEY_DIR_Y     : -0.34,  //   small |y| => low angle => LONG shadows.
  KEY_DIR_Z     : -0.94,  //   -z: light is down-alley, so it rakes back toward spawn.
  SHADOW_STEPS  : 40,     // ray-march iterations toward the key (bounded = cheap).
  SHADOW_MAXDIST: 64.0,   // max march distance (world units) — spans the whole corridor to the far key.
  SHADOW_EPS    : 0.035,  // SDF hit epsilon (crisp hard edge, ~comic).
  SHADOW_K      : 22.0,   // soft-shadow sharpness (HIGH = tiny ~1px penumbra, crisp).
  SHADOW_BIAS   : 0.06,   // start the march this far off the surface (self-shadow guard).
  // --- how shadow becomes authored BLACK in the env ---
  SHADOW_DARK   : 0.70,   // how far a fully-shadowed env point is pulled DOWN (0..1).
  POOL_DEPTH_Z  : 20.0,   // z beyond which shadow is allowed to pool toward full black.
  POOL_DEPTH_FADE:26.0,   // z over which the depth gate ramps fully in (deep = blackest).
  POOL_FLOOR    : 0.06,   // deepest env luminance a focal black pool may reach (near ink).
  BLOWN_NDL     : 0.985,  // key·normal above this clips the surface to pure paper white (RARE — only near-perfect head-on, so contours survive).
  // --- post-pass shadow-pool dilation + light shaft ---
  POOL_DILATE   : 2.0,    // px radius the dark-pool mask is dilated (kills speckle -> masses).
  SHAFT_INTENSITY:0.14,   // white light-shaft additive strength (subtle — must not wash the page).
  SHAFT_WIDTH   : 0.16,   // half-width of the shaft wedge in screen space (0..1).
};
