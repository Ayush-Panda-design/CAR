/** Sedan: balanced, forgiving and drives all four wheels. Sizes are in metres. */
export const sedan = {
  name: 'Sedan',
  color: 0x24507e,
  model: null, // path to a .glb file, or null for the procedural body

  mass: 1620, // kg
  topSpeed: 57, // m/s without boost; air drag is worked out from this
  reverseTopSpeed: 12, // m/s
  weightFront: 0.53, // share of the weight on the front axle
  centerOfMassHeight: 0.46,
  downforce: 1, // N per (m/s)^2

  engine: {
    peakTorque: 430, // Nm
    idleRpm: 800,
    redlineRpm: 6500,
    launchRpm: 2800, // the clutch slips to hold this when pulling away
    braking: 70, // Nm of drag at the redline with the throttle closed
    torqueCurve: [[0, 0.55], [1400, 0.82], [2400, 1], [4400, 0.98], [5600, 0.86], [6500, 0.7]], // [rpm, share of peak]
  },
  gearbox: {
    ratios: [3.5, 2.25, 1.6, 1.22, 0.98, 0.8],
    reverseRatio: 3.2,
    finalDrive: 3.6,
    efficiency: 0.88,
    shiftTime: 0.2, // s without drive
    minShiftInterval: 0.45, // s
    upshiftRpm: 6000, // at full throttle
    upshiftRpmLight: 2900, // at light throttle
    downshiftRpm: 1350, // at light throttle
    kickdownRpm: 3200, // at full throttle
  },
  drive: {
    frontShare: 0.35, // 0 is rear-wheel drive, 1 is front-wheel drive
    differentialLock: 0.35, // 0 lets the wheels of an axle spin freely, 1 locks them together
    inertia: 2.4, // kg m^2 the driveline adds to the driven wheels
  },
  grip: { front: 1.2, rear: 1.26, slide: 0.84 }, // slide: share of grip left when sliding
  brakes: { deceleration: 11.5, frontShare: 0.64, handbrakeTorque: 3600 }, // m/s^2, share, Nm per wheel
  suspension: {
    stiffness: 34, // N per m per kg, per wheel
    dampingCompression: 2.7,
    dampingRebound: 3.4,
    restLength: 0.34,
    travel: 0.18,
    antiRollFront: 10, // N per m per kg
    antiRollRear: 8,
  },
  steering: { maxAngle: 35, response: 1 }, // degrees, multiplier

  dimensions: {
    length: 4.78, width: 1.88, height: 1.46, wheelbase: 2.82, trackFront: 1.58, trackRear: 1.58,
    wheelRadius: 0.335, wheelWidth: 0.23, wheelMass: 20, clearance: 0.29,
  },
  /** Shape of the procedural body. z runs from the nose (-) to the tail (+). */
  body: {
    profile: [ // [z, share of full width, hood or deck height, shoulder height, sill height]
      [-2.39, 0.8, 0.66, 0.56, 0.32], [-2.3, 0.91, 0.76, 0.64, 0.24], [-1.9, 0.98, 0.84, 0.72, 0.21],
      [-1.3, 1, 0.91, 0.79, 0.2], [-0.85, 0.99, 0.96, 0.83, 0.2], [0.2, 0.99, 0.99, 0.86, 0.2],
      [1.2, 1, 1.02, 0.89, 0.2], [1.75, 0.99, 1.03, 0.89, 0.22], [2.2, 0.94, 1.02, 0.86, 0.27], [2.39, 0.87, 0.96, 0.8, 0.37],
    ],
    cabin: {
      windshieldBase: -1.0, windshieldTop: -0.28, roofEnd: 0.92, rearBase: 1.68,
      beltWidth: 0.86, roofWidth: 0.67, pillars: [0.46, 0.84],
    },
    rims: { spokes: 7, color: 0xb9bec4 },
    spoiler: false,
    taxi: false,
  },
  hoodCamera: { y: 1.36, z: -0.8 },
};
