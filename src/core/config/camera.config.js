export const cameraConfig = {
  near: 0.25,
  far: 4200,
  /** Order the camera key steps through. */
  modes: ['chase', 'close', 'hood', 'cinematic'],

  chase: { distance: 7.4, height: 2.7, lookHeight: 1.15, lookForward: 2.5 }, // m
  close: { distance: 5.3, height: 1.85, lookHeight: 1.05, lookForward: 2 },
  hood: { fov: 68, fovAtSpeed: 82, pitch: -2.5 }, // degrees
  cinematic: { distance: 8.5, height: 2.1, heightSwing: 1.2, orbitSpeed: 0.28, fov: 46 }, // m, rad/s, degrees

  speed: {
    fov: 60, // degrees when stationary
    fovAtSpeed: 75, // degrees at referenceSpeed
    referenceSpeed: 55, // m/s
    smoothing: 3, // 1/s
    boostFov: 4, // degrees added while boosting
    extraDistance: 0.8, // m further back at referenceSpeed
  },

  follow: {
    yawStiffness: 34, // spring that swings the camera behind the car, 1/s^2
    yawDamping: 1, // 1 settles without overshoot
    velocityShare: 0.55, // 0 looks where the car points, 1 where it is going
    lagStiffness: 26, // spring for moving back and forth under acceleration, 1/s^2
    lagPerAcceleration: 0.07, // m per m/s^2
    maxLag: 1.1, // m
    heightStiffness: 110, // spring that evens out bumps, 1/s^2
    lookAheadTime: 0.09, // s of travel the view leads the car by
    maxLookAhead: 3.5, // m
    lookAheadSmoothing: 4, // 1/s
  },

  collision: {
    pivotHeight: 1.35, // m above the road that the camera looks out from
    margin: 0.4, // m kept between the camera and a wall
    width: 0.55, // m to each side that is also checked, to clear corners
    minDistance: 1.6, // m
    releaseRate: 3, // how quickly the camera moves back out, 1/s
  },

  shake: { max: 0.3, decay: 7 }, // m, 1/s

  /** Temporary camera for inspecting the city. */
  free: {
    fov: 62,
    speed: 45, // m/s
    boostMultiplier: 4,
    acceleration: 6, // how quickly it reaches full speed, 1/s
    lookSpeed: 0.0028, // rad per pixel dragged
    minHeight: 1.2, // m
    maxPitch: 1.5, // rad
    wheelFactor: 1.2, // speed change per wheel step
    speedLimits: [5, 200], // m/s
  },
};
