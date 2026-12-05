"use strict";

function aiSpeedControl(rawVt, targetSpeed, speed, longitudinalSpeed, capped, out) {
  let throttle = 0;
  let brake = 0;
  const vErr = targetSpeed - speed;

  if (capped) {
    if (vErr > 0) {
      throttle = clamp(vErr * 1.6, 0, 1);
    } else if (vErr < -0.35) {
      brake = clamp(-vErr * 0.78, 0.18, 1);
      if (longitudinalSpeed < 1.2) brake = 0;
    }
  } else if (rawVt > 60 && vErr > -0.2) {
    throttle = 1.0;
  } else if (vErr > 0.05) {
    throttle = clamp(vErr * 1.6, 0.35, 1.0);
  } else if (rawVt > 52 && vErr > -2.8) {
    throttle = clamp(0.82 + vErr * 0.32, 0.0, 0.88);
  } else if (vErr < -0.35) {
    brake = clamp(-vErr * 0.78, 0.18, 1.0);
    if (longitudinalSpeed < 1.2) brake = 0;
  } else {
    throttle = 0.65;
  }

  out[0] = throttle;
  out[1] = brake;
}

const AI_SPEED_INPUTS = new Float64Array(2);
