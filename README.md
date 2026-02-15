# Prism Rush

Prism Rush is a vibrant, fast-restart 3D endless runner designed for web deployment.

## Why this game works

- Single-input controls (drag or A/D keys) keep the game instantly playable.
- Runs are short and intense, with combo multipliers and near-miss rewards.
- Visual identity is neon-forward with bloom, animated sky gradients, particle bursts, and glowing lanes.
- Music and SFX are fully procedural through Web Audio, so there are no external audio assets.

## Gameplay

- Move between 3 lanes to dodge obstacles.
- Collect crystals to increase combo and multiplier.
- Trigger near misses for extra bonus.
- Hit hyper gates to gain burst points and temporary speed boost.

## Controls

- Desktop: `A` / `D` or `Left` / `Right` arrows
- Mobile: drag left or right
- Start/Restart: tap the button, `Space`, or `Enter`

## Run locally

```bash
npm install
npm run dev
```

## Build for deployment

```bash
npm run build
```

Build output is in `dist/` and can be deployed to any static host (Netlify, Vercel static, GitHub Pages, Cloudflare Pages, etc.).
