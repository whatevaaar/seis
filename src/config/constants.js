/* ---------------------------------------------------------------------------
   TUNING CONSTANTS  — grouped up top so feel is easy to tweak.
   ------------------------------------------------------------------------ */
export const T = {
  /* --- movement / weight --- */
  MOVE_ACCEL        : 32.0,   // ground accel (u/s^2) — how fast you reach speed
  MOVE_MAX          : 4.6,    // walk top speed (u/s)
  SPRINT_MAX        : 6.8,    // sprint top speed
  GROUND_FRICTION   : 15.0,   // deceleration when no input (higher = snappier stop)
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
  RL_OPEN_TIME      : 0.28,   // seconds from closed to fully open
  RL_CLOSE_TIME     : 0.24,   // time to commit a partial or complete reload
  RL_STEP_TIME      : 0.085,  // mechanical dwell between successful commands
  RL_ERROR_TIME     : 0.24,   // correct the current operation, never lose seated rounds
  RL_SEAT_TIME      : 0.18,   // final gesture before incrementing ammunition
  RL_GESTURE_TIME   : 0.18,
  RL_DRUM_SPEED     : 15.0,
  RL_MOBILE_SPEED  : 1.35,    // mobile mapping: slow walk, no sprint
  DRY_FIRE_COOLDOWN : 0.22,
  MUZZLE_TIME      : 0.055,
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
  AI_PEEK_TIME      : 1.20,   // s the silhouette stays leaned out & vulnerable (the TELL window)
  AI_PEEK_LEAN      : 0.24,   // s to lean out (telegraph) before the expose window opens
  AI_PEEK_COOLDOWN  : 1.25,    // s hidden behind cover between peeks (cautious baseline)
  AI_WINDUP_TIME    : 0.18,   // visible weapon raise before a shot; cancelled by lost contact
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
  AI_LEAN_DIST      : 1.40,   // how far it leans out of cover to expose (world units)
  TRAJE_START_Z     : 34.0,   // where El Traje begins the encounter (down the alley)
  BLOOD_PER_HIT_TRAJE : 16,
  AI_SIGHT_RANGE        : 39,
  AI_SIGHT_MIN          : .42,
  AI_SIGHT_MAX          : 2.65,
  AI_SIGHT_DECAY        : .62,
  AI_ACQUIRE_CONFIDENCE : .64,
  AI_MEMORY_TIME        : 10,
  AI_RELOAD_MEMORY      : 2.1,
  AI_SOUND_OCCLUDED     : .42,
  AI_MAGAZINE           : 6,
  AI_RELOAD_TIME        : 2.3,
  AI_COVER_OFFSET       : 1.2,
  AI_BODY_RADIUS        : .34,
  AI_STEP_DISTANCE      : 1.4,
  PLAYER_STEP_DISTANCE  : 1.75,


  /* --- SHADOW = STEALTH (exposure mechanic, layered ON TOP of the base AI) ---
     Being in shadow hides you; being in light exposes you. Each frame we read
     litLevel() at the player's chest (0=hidden, 1=fully lit) and at El Traje's
     chest, and use those exposures to modulate detection + effective accuracy.
     Shadows slow acquisition and reduce accuracy but never grant invisibility. */
  STEALTH_CHEST_Y        : 1.40,  // player chest sample height for exposure (y world units)
  STEALTH_ACCURACY_MIN   : 0.22,  // El Traje's accuracy MULTIPLIER floor vs a fully-hidden player
                                   // (shadow cuts his hit chance toward this, never to 0 — still a threat).
  STEALTH_EXPOSE_GAMMA   : 1.6,   // >1 => you must be WELL into the light before you're fully exposed
                                   // (a toe in the shadow already helps). Shapes the hide curve.
  // (El Traje's OWN visual stealth tells — rim/cast-shadow dimming floors — live in
  //  the ART block below, since they're consumed by the world/outline SHADERS.)
};

/* ---------------------------------------------------------------------------
   ART DIRECTION — ink-dark graphic noir. Lights sculpt the geometry, not a
   paper-white remap. Values are display-oriented artistic tuning.
   ------------------------------------------------------------------------ */
export const ART = {
  AMBIENT: 0.085,             // readable charcoal in genuinely unlit spaces
  RIM_POWER: 5.0,
  RIM_STRENGTH: 0.20,
  GRAIN_AMOUNT: 0.007,
  EDGE_STRENGTH: 0.12,        // selective edges, not outlines on every surface
  EDGE_THRESH: 0.52,
  EDGE_SOFT: 0.22,
  CHROMA_GATE: 0.055,
  BLOOD_FLOOR: 0.02,
  // Tone curve used by world post; bands soften to prevent temporal shimmer.
  INK_GUARD: 0.022,
  PAPER_GUARD: 0.965,
  // Placed sources live inside the smaller hotel set. Origin is at the visible
  // shade/window; range is attenuation radius. CPU and WGSL mirror the same rig.
  LIGHTS: [
    [-3.8, 2.9, 1.1, 8.5],
    [ 3.7, 2.65, 10.2, 12.0],
    [-3.6, 2.9, 23.8, 12.5],
    [ 3.2, 2.9, 36.0, 13.0],
    [ 0.0, 2.4, 57.5, 25.0],
  ],
  HERO_LIGHT_IDX: 4,
  KEY_DIR_X:0.0, KEY_DIR_Y:-0.34, KEY_DIR_Z:-0.94,
  LIGHT_RANGE_SOFT:0.50,
  SHADOW_STEPS:40,
  SHADOW_MAXDIST:64.0,
  SHADOW_EPS:0.035,
  SHADOW_K:22.0,
  SHADOW_BIAS:0.08,
};
