/** Animations and effects. Distances are in metres, times in seconds. */
export const fxConfig = {
  bodyMotion: {
    rollPerG: 2.6, // degrees the body leans per g of cornering
    pitchPerG: 2.2, // degrees it dips or squats per g of braking or accelerating
    stiffness: 90, // spring, 1/s^2
    damping: 0.55, // 1 settles without overshoot
    maxAngle: 5, // degrees
    pivotHeight: 0.5,
    steeringWheelRatio: 9, // turns of the steering wheel per turn of the front wheels
  },

  lights: {
    autoNight: 0.5, // headlights switch on by themselves above this darkness (0 to 1)
    blinkRate: 1.5, // flashes per second
    signalSteer: 0.7, // how hard the steering is pushed before the indicator starts
    signalMaxSpeed: 9, // m/s
    signalHold: 0.7, // s the indicator stays on after the steering is let go
  },
  headlights: {
    color: 0xfff1d6,
    intensity: 520, // at night
    dayShare: 0.25, // share of that used in daylight
    distance: 75,
    decay: 1.55,
    angle: 32, // degrees
    penumbra: 0.6,
    dip: 0.9, // how far the beam points down over 10 m
  },
  glows: { head: 1.1, tail: 0.55, brake: 1.0, indicator: 0.6, dayShare: 0.3 }, // halo sizes

  smoke: {
    minSlip: 1.15, // multiple of the grip peak before a tire smokes
    minSlideSpeed: 4.5, // m/s of rubber sliding over the road
    rate: 4, // puffs per second per tire for each m/s above that
    maxRate: 34,
    life: 2.1,
    size: 0.55,
    endSize: 3,
    opacity: 0.29,
  },
  exhaust: { rate: 11, maxSpeed: 22, opacity: 0.16 },
  backfire: { rpmShare: 0.8 }, // share of the redline above which shifting can backfire
  skidMarks: {
    capacity: 3000, // segments kept at once, oldest replaced first
    minSlip: 1.05,
    minSlideSpeed: 2.2,
    segmentLength: 0.3,
    life: 30,
    opacity: 0.62,
  },
  sparks: { perImpact: 8, max: 90, scrapeRate: 11, minScrapeSpeed: 4 },
  collisions: {
    minSpeed: 2.5, // m/s into an obstacle before it counts as a hit
    cooldown: 0.22,
    shake: 0.022, // m of camera shake per m/s
    dentSpeed: 4,
    dentPerSpeed: 0.014, // m of dent per m/s
    maxDent: 0.2,
    dentRadius: 0.95,
    crackSpeed: 10, // m/s that cracks the windshield
    damagePerSpeed: 0.016, // share of full damage per m/s above dentSpeed
  },
  speedLines: { strength: 0.5, minSpeed: 14 },
  steam: {
    share: 0.16, // share of manholes that steam
    range: 140, // only vents this close to the camera are active
    rate: 6, // puffs per second per vent
    life: 4.2,
    size: 0.5,
    endSize: 2.6,
    rise: 1.1,
    opacity: 0.3,
  },
  wind: { x: 0.45, z: 0.2 }, // m/s, carries smoke and steam
};
