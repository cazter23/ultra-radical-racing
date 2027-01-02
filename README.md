# Ultra Radical Racing

**Arcade 3D street racing right in your browser.** Throw your car sideways through neon-lit bay circuits, sunlit harbour interchanges, alpine dam canyons, and steelworks quarries—chain drifts and airtime to charge nitro, customize 15 machines in Bay 07 Garage, and race AI rivals or up to 4 friends locally or online.

![Shinkai Bay — Ultra Radical Racing](public/circuits/shinkai-bay.webp)

---

## Highlights

- **8 handcrafted 3D circuits** with bridges, elevation changes, tunnels, split routes, and big jumps—each playable in **Daylight**, **Golden Hour**, **Dusk**, or **Night**.
- **15 distinct cars across 3 classes** (*Street*, *Tuner*, *Super*), each with its own body, handling character, and tuning potential.
- **Bay 07 Garage & cash economy:** Earn cash from podium finishes and style bonuses (drifts, airtime, clean racing) to unlock new rides, visual mods, and 4 tiers of performance upgrades.
- **Solo, Splitscreen & Online Multiplayer:** Race up to 5 AI rivals, share a screen with 2–4 players in **Local Battle**, or host a 2–4 player **Online Battle** room with a 4-character invite code—no accounts required.
- **Keyboard & Gamepad ready:** Full Xbox/PlayStation controller support, rebindable controls, built-in idle power-saver presets, and adaptive graphics presets that run smoothly on laptops and desktops alike.
- **12-track soundtrack** with time-of-day playlists (`N` skips to the next track anytime).

---

## Play Locally in 30 Seconds

You need [Node.js](https://nodejs.org/) 22 or newer and a modern browser with WebGL.

```bash
git clone https://github.com/cazter23/ultra-radical-racing.git
cd ultra-radical-racing
npm install
npm run dev
```

Open **http://localhost:5173** and hit the grid.

> **Want to host it online for friends?** You can deploy both the game and its online multiplayer room server together on a free Cloudflare Workers account—see [relay/README.md](relay/README.md) for the 4-command setup.

---

## The 8 Circuits

Every circuit features alternate legal splits, elevation changes, and signature jumps.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="public/circuits/shinkai-bay.webp" alt="Shinkai Bay" width="100%" /><br />
      <strong>1. Shinkai Bay</strong> · <em>Night</em><br />
      Neon waterfront loop through Akiba neon corridors, an elevated skyway, bay tunnel, and the Harbour Jump.
    </td>
    <td width="50%" valign="top">
      <img src="public/circuits/kurogane-ridge.webp" alt="Kurogane Ridge" width="100%" /><br />
      <strong>2. Kurogane Ridge</strong> · <em>Night</em><br />
      Coastal cliffside touge with a dual-branch ridge split, illuminated rock galleries, and a cable-stayed bay bridge.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="public/circuits/minato-interchange.webp" alt="Minato Freight &amp; Interchange" width="100%" /><br />
      <strong>3. Minato Freight &amp; Interchange</strong> · <em>Daylight</em><br />
      Three-tier sunlit port interchange featuring a rail-yard vs. flyover split, container cranes, and a quay jump.
    </td>
    <td width="50%" valign="top">
      <img src="public/circuits/arashi-dam.webp" alt="Arashi Dam &amp; Canyon" width="100%" /><br />
      <strong>4. Arashi Dam &amp; Canyon</strong> · <em>Dusk</em><br />
      High-altitude alpine climb across a narrow hydro-dam crest, twin canyon split tunnels, and a dramatic spillway plunge.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="public/circuits/yotsuba-metro.webp" alt="Yotsuba Metro Circuit" width="100%" /><br />
      <strong>5. Yotsuba Metro Circuit</strong> · <em>Golden Hour</em><br />
      Tight urban street and rail-trench circuit with a 3D-stacked split, Central Station hairpin, and Golden Overpass hop.
    </td>
    <td width="50%" valign="top">
      <img src="public/circuits/tatsumi-wangan.webp" alt="Tatsumi Wangan Loop" width="100%" /><br />
      <strong>6. Tatsumi Wangan Loop</strong> · <em>Golden Hour</em><br />
      High-speed bay expressway through a curved immersed tube, island hop, and a late-lap Toll vs. Parking Area split.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="public/circuits/sakuragi-canal.webp" alt="Sakuragi Old Town &amp; Canal" width="100%" /><br />
      <strong>7. Sakuragi Old Town &amp; Canal</strong> · <em>Daylight</em><br />
      Technical sunlit street grid with barricaded crossroads, dual legal splits, a canal underpass, and a drawbridge hop.
    </td>
    <td width="50%" valign="top">
      <img src="public/circuits/kazan-steelworks.webp" alt="Kazan Steelworks &amp; Quarry" width="100%" /><br />
      <strong>8. Kazan Steelworks &amp; Quarry</strong> · <em>Dusk</em><br />
      Twilight blast furnaces with 28 m of vertical drop, an airborne ore-conveyor jump vs. furnace tunnel split, and an open-pit quarry.
    </td>
  </tr>
</table>

---

## 15 Cars & Bay 07 Garage

Pick a machine to match your driving style—from nimble hot-hatches and drift fastbacks to futuristic hyper-GTs and longtail prototypes:

| Class | Cars |
|---|---|
| **Street** | **Shinkai RS** · **Kanjo R** · **Kitsune** · **Sora Spyder** · **Bayside 280** |
| **Tuner** | **Breaker GT** · **Strada EVO** · **Ronin RX** · **Kurogane Tourer** · **Koru Spec-V** |
| **Super** | **Vector S** · **Solstice LM** · **Sirocco** · **Velune 45** · **Helios-9** |

Make every car yours in **Bay 07 Garage**:
- **Visual Customization:** 24 paints & 7 custom finishes (*Gloss, Metallic Flake, Satin, Matte, Pearl, Color-Shift, Liquid Chrome*), 6 wheel styles & 12 rim finishes, tyre walls, brake calipers, ride stance, liveries & crew decals, 4 body kits (*Stock, Street Aero, Widebody, 2045 Cyber*), aero wings, headlight tints, and underglow.
- **Performance Upgrades:** Upgrade **Engine**, **Turbo**, **Tyres**, and **Drift** across 4 tiers (*Stock → Street → Pro → Radical*). Your saved builds carry straight into races.

---

## Ways to Play

- **Solo Race:** Pick any circuit, lap count (1–10), time of day, and up to 5 AI rivals on **Easy**, **Normal**, or **Hard**.
- **Local Battle (2–4 Players):** Go to **Multiplayer → Local Battle** to race on one PC using shared keyboard presets and/or connected gamepads, with horizontal, vertical, or quad layouts and optional Fair Play / catch-up toggles.
- **Online Battle (2–4 Players):** Go to **Multiplayer → Online Battle** to assemble up to 4 cars in the live Car Meet lobby and share a 4-character room code or invite link—no login needed.

---

## Controls

Controls can be rebound in **Settings**, and Xbox/PlayStation controllers work automatically over USB or Bluetooth.

| Action | Keyboard | Gamepad |
|---|---|---|
| **Drive / Steer** | `W A S D` or Arrow keys | Left Stick · `RT`/`R2` Gas · `LT`/`L2` Brake |
| **Drift** | `Shift` | `B` / `Circle` or `RB` / `R1` |
| **Nitro Boost** | `Space` | `A` / `Cross` |
| **Reset Car** | `R` | `View` / `Select` / `Share` |
| **Pause / Back** | `Enter` / `Escape` | `Start` / `Options` |
| **Speed FX On/Off** | `F` | `Y` / `Triangle` |
| **Next Music Track** | `N` | — |
| **Mute Audio** | `M` | — |

### Driving Tips
- **Tap `Shift` entering corners** to kick the tail out and hold a clean drift—drifting builds your nitro meter fast.
- **Save `Space` (Nitro) for corner exits and long straights** (or before a ramp to clear jumps cleanly).
- **Watch for split routes:** Most circuits have faster risk/reward branches alongside safer main lines.
- **Running on a laptop or integrated GPU?** Graphics automatically scale to Low for smooth framerates, and you can also toggle presets in **Settings** or open the game with `/?gfx=low`.

---

<details>
<summary><strong>For Developers &amp; Contributors</strong></summary>

Built with **Three.js**, **TypeScript**, **Vite**, and **Rapier** (fixed 120 Hz physics simulation).

```bash
npm run dev        # Vite dev server (http://localhost:5173)
npm run build      # TypeScript check + production build
npm test           # Fast Vitest suite (~90 s)
npm run test:full  # Full suite including seeded race simulations
npm run test:mp    # Live multiplayer relay smoke test
npm run deploy     # Build + deploy game & Cloudflare Workers relay
```

- **Agent & contributor guide:** [AGENTS.md](AGENTS.md)
- **URL flags, shortcuts & dev hooks:** [docs/CONTROLS.md](docs/CONTROLS.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Roadmap:** [docs/ROADMAP.md](docs/ROADMAP.md)
- **Online relay setup:** [relay/README.md](relay/README.md)

</details>
