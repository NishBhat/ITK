# Snake Arena (TypeScript + Multiplayer + Vercel)

A `30 × 30` grid Snake web application built with **TypeScript**, **HTML5 Canvas**, **Web Audio API**, **PeerJS (WebRTC)**, and **Vite**, ready for one-click Vercel deployment.

## Features
- **`30 × 30` grid** across **Solo**, **Local 2P** (`WASD` vs `Arrow Keys`), and **Online Room** (zero-backend WebRTC via PeerJS + `?room=CODE` invite link)
- **Distinct snake colours**: Emerald, Gold, Silver, Platinum, Cyan, Red (plus Violet & Coral)
- **Snake-to-snake collisions & food drops**: Hitting another snake's body kills your snake and drops food along your body segments
- **Timed special food**: Golden Apples (`+3` pts) and Hyper Berries (`+5` pts) spawn periodically with countdown rings before disappearing
- **Web Audio synth**: Background music loop + regular/special food & collision SFX with mute toggles
- **Rankings**: **Top 10 All-Time** leaderboard for Solo mode (`localStorage`) and live **Match Rankings** for Multiplayer

## Deploy to Vercel (One-Click Import)
1. Push this repo to GitHub (`https://github.com/NishBhat/ITK`).
2. Import the repository in [Vercel](https://vercel.com/new) and click **Deploy** (`vercel.json` is pre-configured with Vite `dist/` output and zero required environment variables).

## Local Development

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd run dev
```
