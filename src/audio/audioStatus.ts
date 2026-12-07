// Runtime audio state for the HUD (not tuning). Node-safe. Written by the audio system.

export const AUDIO_STATUS = {
  /**
   * True while a gamepad is connected but the AudioContext isn't running. Browsers don't count gamepad
   * input as a user gesture, so the HUD asks for one click or key press.
   */
  needsGesture: false,
};
