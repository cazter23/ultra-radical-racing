# Engine loop credits

All four loops come from one recording session: **"The Dyno Sessions: 190E"** by **Chippy569** on
Freesound (pack: https://freesound.org/people/Chippy569/packs/9658/). It's a Mercedes-Benz 190E-16V
on a dynamometer, recorded with an Audix D6 about 1 ft behind the exhaust outlet. The pack
description credits the session to David of Track Time Audio, funded on Kickstarter.

Every source file is released under **CC0 1.0** (public domain dedication):
https://creativecommons.org/publicdomain/zero/1.0/. No attribution is required; it is given anyway.

## How the loops were made

All four were made with `scripts/prepare-engine-loops.mjs` (plain Node) from the original 96 kHz,
24-bit mono WAVs:

1. 2nd-order high-pass at 25 Hz (removes DC and sub-audible rumble).
2. Resampled to 48 kHz (windowed-sinc).
3. Trimmed to a 0.6–1.2 s section. The loop point was chosen by cross-correlation so that the seam
   is in phase.
4. A 40 ms raised-cosine crossfade at the seam, into the audio just before the loop start, so the
   loop has no click. Seam curvature is 0.36–0.53× the 99.9th percentile of the loop's own, so there
   is no spike.
5. One common gain for all four (+4.3 dB, peak at -1 dBFS), so their relative loudness is as recorded.
6. Saved as 16-bit mono PCM WAV with TPDF dither.

The RPM values in `src/audio/engineSamples.ts` are measured, not taken from the original file names.
On an inline-four, the firing frequency is rpm / 30.

The pack's "500 rpm" takes (19_500_D6, 21_500_D6) were downloaded but not used. Measured, the
on-load one runs at ~2580 rpm, so it's a second take of 19_2500. The off-load one wanders between
~2000 and ~2650 rpm and is too unsteady to loop.

## on_low.wav

- **Source:** https://freesound.org/people/Chippy569/sounds/162509/ ("19_2500_D6.wav")
- **Author:** Chippy569
- **Licence:** CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- **Recording:** full engine load (on throttle), labelled ~2500 rpm; measured 2550 rpm (firing 85.0 Hz).
- **Edits:** steps 1–6 above; 0.892 s loop taken from 3.830 s.

## on_high.wav

- **Source:** https://freesound.org/people/Chippy569/sounds/162512/ ("20_6500_D6.wav")
- **Author:** Chippy569
- **Licence:** CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- **Recording:** full engine load (on throttle), labelled ~6500 rpm; measured 6210 rpm (firing 207 Hz).
- **Edits:** steps 1–6 above; 0.620 s loop taken from 0.930 s.

## off_low.wav

- **Source:** https://freesound.org/people/Chippy569/sounds/162518/ ("21_2500_D6.wav")
- **Author:** Chippy569
- **Licence:** CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- **Recording:** zero engine load (in neutral), labelled ~2500 rpm; measured 2430 rpm (firing 81.0 Hz).
- **Edits:** steps 1–6 above; 1.038 s loop taken from 0.680 s.

## off_high.wav

- **Source:** https://freesound.org/people/Chippy569/sounds/162521/ ("21_6500_D6.wav")
- **Author:** Chippy569
- **Licence:** CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/
- **Recording:** zero engine load (in neutral), labelled ~6500 rpm; measured 6290 rpm (firing 209.7 Hz).
- **Edits:** steps 1–6 above; 0.667 s loop taken from 1.230 s.
