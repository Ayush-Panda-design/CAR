/** Sports coupe: light, fast and sharp. Sizes are in metres. */
export const coupe = {
  name: 'Sports coupe',
  color: 0xc4161c,
  model: null, // path to a .glb file, or null for the procedural body

  mass: 1380, // kg
  topSpeed: 68, // m/s without boost; air drag is worked out from this
  reverseTopSpeed: 14, // m/s
  weightFront: 0.5, // share of the weight on the front axle
  centerOfMassHeight: 0.42,
  downforce: 1.5, // N per (m/s)^2

  engine: {
    peakTorque: 540, // Nm
    idleRpm: 950,
    redlineRpm: 7600,
    launchRpm: 3600, // the clutch slips to hold this when pulling away
    braking: 75, // Nm of drag at the redline with the throttle closed
    torqueCurve: [[0, 0.5], [1500, 0.7], [3000, 0.88], [4800, 1], [6200, 0.97], [7600, 0.8]], // [rpm, share of peak]
  },
  gearbox: {
    ratios: [3.2, 2.2, 1.65, 1.29, 1.04, 0.85],
    reverseRatio: 3,
    finalDrive: 3.8,
    efficiency: 0.9,
    shiftTime: 0.13, // s without drive
    minShiftInterval: 0.35, // s
    upshiftRpm: 7100, // at full throttle
    upshiftRpmLight: 3600, // at light throttle
    downshiftRpm: 1700, // at light throttle
    kickdownRpm: 4000, // at full throttle
  },
  drive: {
    frontShare: 0, // 0 is rear-wheel drive, 1 is front-wheel drive
    differentialLock: 0.5, // 0 lets the wheels of an axle spin freely, 1 locks them together
    inertia: 2.2, // kg m^2 the driveline adds to the driven wheels
  },
  grip: { front: 1.42, rear: 1.45, slide: 0.84 }, // slide: share of grip left when sliding
  brakes: { deceleration: 14, frontShare: 0.62, handbrakeTorque: 3600 }, // m/s^2, share, Nm per wheel
  suspension: {
    stiffness: 46, // N per m per kg, per wheel
    dampingCompression: 3.4,
    dampingRebound: 4.2,
    restLength: 0.3,
    travel: 0.15,
    antiRollFront: 15, // N per m per kg
    antiRollRear: 12,
  },
  steering: { maxAngle: 34, response: 1.15 }, // degrees, multiplier

  dimensions: {
    length: 4.42, width: 1.92, height: 1.26, wheelbase: 2.62, trackFront: 1.62, trackRear: 1.62,
    wheelRadius: 0.335, wheelWidth: 0.26, wheelMass: 21, clearance: 0.27,
  },
  /** Shape of the procedural body. z runs from the nose (-) to the tail (+). */
  body: {
    profile: [ // [z, share of full width, hood or deck height, shoulder height, sill height]
      [-2.21, 0.72, 0.56, 0.48, 0.3], [-2.12, 0.86, 0.63, 0.54, 0.21], [-1.75, 0.96, 0.72, 0.62, 0.18],
      [-1.2, 1, 0.8, 0.7, 0.18], [-0.6, 0.97, 0.88, 0.75, 0.18], [0.3, 0.965, 0.92, 0.79, 0.18],
      [1.0, 0.99, 0.95, 0.83, 0.18], [1.5, 1, 0.96, 0.84, 0.19], [2.0, 0.94, 0.95, 0.81, 0.26], [2.21, 0.86, 0.89, 0.75, 0.36],
    ],
    cabin: {
      windshieldBase: -0.72, windshieldTop: 0.04, roofEnd: 0.88, rearBase: 1.62,
      beltWidth: 0.82, roofWidth: 0.64, pillars: [0.72],
    },
    rims: { spokes: 10, color: 0x2b2e33 },
    spoiler: true,
    taxi: false,
  },
  hoodCamera: { y: 1.24, z: -0.55 },
};
