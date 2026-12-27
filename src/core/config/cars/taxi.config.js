/** Yellow taxi: heavy, soft and easy to slide. Sizes are in metres. */
export const taxi = {
  name: 'Yellow taxi',
  color: 0xf2a90a,
  model: null, // path to a .glb file, or null for the procedural body

  mass: 1950, // kg
  topSpeed: 48, // m/s without boost; air drag is worked out from this
  reverseTopSpeed: 11, // m/s
  weightFront: 0.54, // share of the weight on the front axle
  centerOfMassHeight: 0.5,
  downforce: 0.7, // N per (m/s)^2

  engine: {
    peakTorque: 445, // Nm
    idleRpm: 700,
    redlineRpm: 5600,
    launchRpm: 2300, // the clutch slips to hold this when pulling away
    braking: 65, // Nm of drag at the redline with the throttle closed
    torqueCurve: [[0, 0.6], [1200, 0.88], [2200, 1], [3600, 0.96], [4700, 0.82], [5600, 0.62]], // [rpm, share of peak]
  },
  gearbox: {
    ratios: [3.3, 2.15, 1.5, 1.14, 0.92, 0.76],
    reverseRatio: 3.1,
    finalDrive: 3.7,
    efficiency: 0.85,
    shiftTime: 0.3, // s without drive
    minShiftInterval: 0.6, // s
    upshiftRpm: 5100, // at full throttle
    upshiftRpmLight: 2400, // at light throttle
    downshiftRpm: 1150, // at light throttle
    kickdownRpm: 2600, // at full throttle
  },
  drive: {
    frontShare: 0, // 0 is rear-wheel drive, 1 is front-wheel drive
    differentialLock: 0.3, // 0 lets the wheels of an axle spin freely, 1 locks them together
    inertia: 2.6, // kg m^2 the driveline adds to the driven wheels
  },
  grip: { front: 1.04, rear: 1.08, slide: 0.86 }, // slide: share of grip left when sliding
  brakes: { deceleration: 9.8, frontShare: 0.64, handbrakeTorque: 3800 }, // m/s^2, share, Nm per wheel
  suspension: {
    stiffness: 23, // N per m per kg, per wheel
    dampingCompression: 1.9,
    dampingRebound: 2.5,
    restLength: 0.4,
    travel: 0.22,
    antiRollFront: 6, // N per m per kg
    antiRollRear: 4,
  },
  steering: { maxAngle: 37, response: 0.82 }, // degrees, multiplier

  dimensions: {
    length: 5.05, width: 1.96, height: 1.52, wheelbase: 2.92, trackFront: 1.64, trackRear: 1.64,
    wheelRadius: 0.345, wheelWidth: 0.23, wheelMass: 23, clearance: 0.31,
  },
  /** Shape of the procedural body. z runs from the nose (-) to the tail (+). */
  body: {
    profile: [ // [z, share of full width, hood or deck height, shoulder height, sill height]
      [-2.52, 0.88, 0.75, 0.62, 0.34], [-2.44, 0.95, 0.85, 0.7, 0.26], [-2.0, 0.99, 0.92, 0.77, 0.23],
      [-1.4, 1, 0.97, 0.82, 0.22], [-0.9, 1, 1.01, 0.86, 0.22], [0.2, 1, 1.03, 0.88, 0.22],
      [1.3, 1, 1.04, 0.89, 0.22], [1.9, 0.99, 1.03, 0.88, 0.24], [2.4, 0.95, 1.0, 0.84, 0.29], [2.52, 0.9, 0.94, 0.79, 0.38],
    ],
    cabin: {
      windshieldBase: -1.02, windshieldTop: -0.4, roofEnd: 1.0, rearBase: 1.58,
      beltWidth: 0.87, roofWidth: 0.71, pillars: [0.45, 0.85],
    },
    rims: { spokes: 5, color: 0x9da2a8 },
    spoiler: false,
    taxi: true,
  },
  hoodCamera: { y: 1.4, z: -0.82 },
};
