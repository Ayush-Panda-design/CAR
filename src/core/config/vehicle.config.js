/** Driving settings shared by every car. Values for one car are in the cars folder. */
export const vehicleConfig = {
  startCar: 'coupe',
  /** Northbound on the plaza's avenue, looking towards the billboards. */
  spawn: { avenue: 2, laneOffset: 5.25, z: 352, heading: 0 },

  /** Driving aids. Each can be switched off on its own. */
  assists: {
    tractionControl: true,
    antiLockBrakes: true,
    driftAssist: true,
    antiRoll: true,
  },

  steering: {
    turnRate: 3.4, // how fast the wheels turn in, 1/s
    returnRate: 5.5, // how fast they return to the centre, 1/s
    speedForSlowerTurn: 45, // m/s at which turnRate has halved
    cornerGrip: 1.05, // share of the grip that full lock asks for at speed
    slipAngle: 5.5, // degrees added to that, so the front tires can reach their peak
  },

  tires: {
    peakSlipAngle: 8, // degrees of slip at which side grip peaks
    peakSlipRatio: 0.11, // wheel spin or lock at which drive and brake grip peaks
    slideOnset: 4, // multiple of the peak slip at which a tire is fully sliding
    minSlipSpeed: 4, // m/s, keeps slip well-behaved near standstill
    rollingResistance: 0.013,
  },

  tractionControl: { limit: 0.96, driftRelease: 6 }, // share of grip used; how far a drift loosens it
  antiLockBrakes: { limit: 0.97 }, // share of grip used

  handbrake: {
    rearGrip: 0.62, // rear side grip while it is held
    engageRate: 14, // 1/s
    releaseRate: 3.2, // 1/s, lower keeps the tail loose for longer after letting go
  },

  drift: {
    startAngle: 9, // degrees of slide at which the assist fades in
    fullAngle: 20, // degrees of slide at which it works fully
    minSpeed: 6, // m/s
    counterSteer: 0.8, // how closely the front wheels follow the direction of travel
    targetAngle: 38, // degrees of slide when steering fully into the drift
    angleStrength: 11, // pull towards that angle, 1/s^2
    yawDamping: 5, // 1/s
    maxYawAcceleration: 11, // rad/s^2
    sideGrip: 0.82, // share of side grip left while drifting, so slides run wide and keep their speed
    momentum: 0.75, // share of the speed lost to sliding that is given back, at full throttle
  },

  antiRoll: {
    rollInfluence: 0.35, // how much cornering force leans the car, 1 is realistic
    pitchInfluence: 0.55, // how much braking and accelerating tips it, 1 is realistic
    freeAngle: 8, // degrees the car may lean before the assist helps
    strength: 26, // 1/s^2
    damping: 4, // 1/s
    airDamping: 1.6, // 1/s, calms spinning while no wheel touches the ground
  },

  boost: {
    torqueMultiplier: 1.6,
    drainTime: 3.5, // s from full to empty
    rechargeTime: 9, // s from empty to full
    rechargeDelay: 0.8, // s after letting go
    minimumToStart: 0.12, // charge needed to start boosting again
  },

  reverse: {
    stopSpeed: 0.7, // m/s that counts as stopped
    holdTime: 0.18, // s the brake must be held after stopping
  },

  collisions: { wallFriction: 0.06, restitution: 0.12 },
  maxDownforce: 1, // multiple of the car's weight
  resetDropHeight: 0.12, // m
  waterResetHeight: -4, // m, falling below this puts the car back on a road
};
