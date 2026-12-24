# Room Speed Map

Measure internet speed at different spots in a room and see the results on a 3D map of that room.

![The 3D room with a speed label at each spot](docs/room.png)

**Contents:** [Overview](#overview) · [How it works](#how-it-works) · [How the network is measured](#how-the-network-is-measured) · [Technology and why](#technology-and-why) · [Code structure](#code-structure) · [Backend API](#backend-api) · [Reliability](#reliability) · [Privacy and security](#privacy-and-security) · [Limits](#limits) · [Run it](#run-it) · [Development](#development) · [Demo script](#demo-script) · [Team questions](#questions-the-team-may-ask)

## Overview

**Problem:** internet can be fast in one corner of a room and slow in another. A normal speed test gives one number and does not record where you were standing.

**Solution:** stand at a spot, pick it in the app, and press **Measure**. The app runs a real speed test and shows the result at that spot in the 3D room, coloured from red (slow) to blue (fast).

| Feature | Detail |
| --- | --- |
| Spots | 5 fixed (4 corners and the center), plus 1 custom spot |
| Values measured | Download, upload, latency, jitter |
| 3D room | 6 × 6 m floor, 3 m high. Rotate and zoom with mouse or touch |
| Devices | Laptop and phone. Both show the same saved readings |
| Storage | One JSON file on the laptop. No database or account |

> It measures **internet speed**, not Wi-Fi signal strength (dBm). Browsers do not give web pages access to signal strength.

## How it works

```
 Phone or laptop browser                          Internet
 ┌─────────────────────────────┐   speed test   ┌───────────────────────┐
 │ React page + 3D room        │ <────────────> │ Cloudflare            │
 │ Cloudflare speed test       │                │ speed.cloudflare.com  │
 └──────────────┬──────────────┘                └───────────────────────┘
                │ save and load readings (/api)
 ┌──────────────▼──────────────┐
 │ Node.js + Express (laptop)  │ ───> data/readings.json
 └─────────────────────────────┘
```

1. The user picks a spot and presses **Measure**.
2. The **browser** exchanges test data directly with Cloudflare. This traffic does not pass through our server, so the result belongs to the device in your hand.
3. The browser checks that all four values are valid and sends them to our server.
4. The server checks them again, adds the time, and saves them.
5. The 3D label and colour update. Other open devices refresh every 5 seconds.

## How the network is measured

We use the **`@cloudflare/speedtest`** library. It sends real HTTP requests to Cloudflare and times them with the browser's built-in **Resource Timing API**.

**We do not capture packets.** The app does not use Wireshark, Npcap or similar tools, and it cannot see anyone's traffic. It only times its own test requests.

| Value | Meaning | How it is calculated |
| --- | --- | --- |
| **Download** (Mbps) | Speed of receiving data: video, web pages | Data size ÷ time. The 90th percentile of the samples is used |
| **Upload** (Mbps) | Speed of sending data: video calls, backups | Same method, sending data |
| **Latency** (ms) | Delay before a reply arrives. Lower is better | Time to the first byte minus server time. The median of the samples is used |
| **Jitter** (ms) | How much the delay varies. Lower is better | Average difference between one latency sample and the next |

The 90th percentile means 90% of samples were at or below that speed. It shows what the connection can reach without relying on a single highest sample.

**Test plan** (in `src/runSpeedTest.js`):

| Step | Requests |
| --- | --- |
| Latency | 20 small requests |
| Download | 5 × 100 KB, 5 × 1 MB, 3 × 10 MB, 2 × 25 MB |
| Upload | 5 × 100 KB, 5 × 1 MB, 3 × 10 MB |

Sizes start small and grow. When requests of one size take more than about a second, larger ones are skipped, so slow connections use less data. The full plan is about 121 MB. We made it smaller than Cloudflare's default, which can use over 1 GB.

**Colours** are based on download speed:

| Mbps | Under 10 | 10 – 25 | 25 – 50 | 50 – 100 | 100+ | Not measured |
| --- | --- | --- | --- | --- | --- | --- |
| Colour | Red | Orange | Yellow | Light blue | Dark blue | Grey |

Red to blue is used because red to green is hard to read for many colour-blind people.

## Technology and why

The whole project is **JavaScript**, so the browser and server share one language and the same validation code.

### Used by the app

| Technology | What it does here | Why we use it |
| --- | --- | --- |
| **React 19** | Buttons, details panel, messages | When a reading changes, the list, panel and 3D room all update from the same data |
| **Three.js** | Draws the 3D room using WebGL | Gives 3D in a normal browser, with no plugin or app to install |
| **React Three Fiber** | Lets us write Three.js objects as React components | The 3D room uses the same data and structure as the rest of the page |
| **Drei** | Rotate and zoom controls (`OrbitControls`) | Mouse and touch controls are ready made |
| **@cloudflare/speedtest** | Measures the connection | Tested measuring logic and Cloudflare's test servers, so we do not run our own |
| **Node.js** | Runs the server on the laptop | Same language as the frontend, and built-in file and network functions |
| **Express 5** | Serves the page and the `/api` routes | Small and well known, which suits a handful of routes |
| **JSON file** | Stores readings | At most 6 readings, so a database would only add setup work |
| **Plain CSS** | Layout for laptop and phone | One small page does not need a CSS framework |

### Used for development

| Tool | What it does here | Why we use it |
| --- | --- | --- |
| **Vite** | Builds the page, live reload while coding | Fast, with little configuration |
| **@vitejs/plugin-react** | Adds React support to Vite | Handles React's JSX syntax |
| **Vitest** | Unit and backend tests | Works directly with Vite |
| **Supertest** | Sends test requests to the Express API | Tests the API without starting a separate server |
| **playwright-core** | Tests the app in real Chrome | Covers 3D, touch, offline and phone-size behaviour. Uses installed Chrome |
| **concurrently** | Runs backend and frontend together | One command for development |

### Alternatives

| Alternative | Why not here |
| --- | --- |
| Wireshark or packet capture | Shows packet contents and flows, needs installation and extra permissions, and does not run on a phone browser. We only need speed |
| Our own speed test server | On the laptop, it would measure only the local network, not the internet |
| Native mobile app | Could read signal strength on Android, but needs separate builds and installation |
| Database | Too much for six readings. Worth adding for history or many rooms |

## Code structure

| Path | Purpose |
| --- | --- |
| `src/App.jsx` | Main page: spots, Measure button, details, errors |
| `src/Room3D.jsx` | 3D room: walls, furniture, markers, labels, camera |
| `src/runSpeedTest.js` | Runs the speed test, handles cancel, timeout and failure |
| `src/api.js` | Browser calls to our server |
| `src/styles.css` | Page styling |
| `server/index.js` | Starts the server and prints the phone address |
| `server/app.js` | API routes |
| `server/store.js` | Reads and writes the JSON file |
| `shared/spots.js` | Room size and spot positions |
| `shared/readings.js` | Validation, colours, number format |
| `tests/`, `e2e/` | Automated tests |
| `data/readings.json` | Saved readings, created on first save |

The room size is `ROOM` in `shared/spots.js`. If you change it, also update the spot positions and `EXTRA_LIMIT` there, and check the camera position in `src/Room3D.jsx`. The room is a drawing: its size does not affect the speed results.

## Backend API

| Method and path | Purpose |
| --- | --- |
| `GET /api/state` | All readings and the custom spot |
| `PUT /api/readings/:spotId` | Save or replace a reading |
| `DELETE /api/readings/:spotId` | Delete a reading |
| `PUT /api/extra-spot` | Add the custom spot |
| `DELETE /api/extra-spot` | Remove the custom spot and its reading |

## Reliability

- **No made-up results.** If a test fails or is incomplete, nothing is saved and any earlier reading is kept.
- **Tests stop when the result would be unreliable:** connection lost, app sent to the background, no progress for 30 seconds, or 3 minutes in total.
- **Safe saving.** Writes happen one at a time, to a temporary file that then replaces the real one, so a crash should not leave a half-written file.
- **Damaged data is not overwritten.** The app reports an error instead.
- **Without WebGL,** the 3D room shows a message and the rest of the app still works.

## Privacy and security

- Readings are stored on the laptop. The app has no accounts and does not ask for location.
- The speed test connects to Cloudflare, which sees the device's public IP address and receives the test results.
- There is **no login**. Anyone on the same network can open the app and change readings while it runs. Use it on a trusted network, and do not expose it to the internet.
- The app uses plain HTTP on the local network.

## Limits

- It does not show Wi-Fi signal strength, channel or interference.
- Speed also depends on the internet provider, other users and the device, not only the spot.
- Only the latest reading per spot is kept. There is no history.
- There is one room with a fixed shape.

**Possible next steps:** history and averages per spot, several rooms, custom room size, CSV export, login.

## Run it

You need **Node.js 22.12 or newer** (an even-numbered LTS version is recommended) and an internet connection.

```
npm install      (first time only)
npm start
```

Open http://localhost:3000. Press Ctrl+C in the terminal to stop.

### Open it on your phone

1. Connect the phone to the same Wi-Fi as the laptop, and keep `npm start` running.
2. The terminal prints a **Phone** address, such as `http://192.168.1.20:3000`. Open it in the phone's browser.
   If several are listed, use the one marked Wi-Fi.

If it does not load:
- Type `http://`, not `https://`.
- If Windows asks about Node.js, allow it on private networks.
- Guest Wi-Fi networks often block devices from reaching each other.
- The address can change when the laptop reconnects. Check the terminal again.

The phone runs its own test, so turn off mobile data to be sure it measures the Wi-Fi.

### Measure

1. Stand facing the window. "Left" and "right" are from that view, and "front" is the window side.
2. Go to a spot, pick it, and press **Measure**. Keep the app open until it finishes, usually about a minute.
3. Measuring again replaces that spot's reading.

For a fair comparison:
- Use the same device at every spot. Phones and laptops give different speeds.
- Repeat a test before trusting a small difference. Speed changes from minute to minute.
- Watch data use on a mobile hotspot: up to about 121 MB per test.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Live reload at http://localhost:5173 (needs port 3000 free) |
| `npm test` | Unit and backend tests |
| `npm run build` | Builds the page into `dist/` |
| `npm run test:browser` | Checks the app in installed Chrome. Run the build first. It runs two real speed tests |

Set the `PORT` environment variable to use a port other than 3000.

## Demo script

About 5 minutes. Before the meeting, measure 3 or 4 spots and check that the phone can open the app.

1. **Problem:** "One speed test does not tell you where in the room the internet is slow."
2. **Room:** rotate and zoom, then explain the colours.
3. **Live test:** pick an unmeasured spot and press Measure. While it runs, explain [how the network is measured](#how-the-network-is-measured).
4. **Phone:** open the same address and show the same readings.
5. **Technology:** show the [diagram](#how-it-works), then the [technology table](#technology-and-why).
6. **Close:** be open about the [limits](#limits) and next steps.

## Questions the team may ask

**Do we capture network traffic?**
No. We time our own test requests to Cloudflare.

**Is this Wi-Fi speed or internet speed?**
Internet speed through the Wi-Fi. If the provider's line is the slowest part, all spots can look similar.

**Why Cloudflare?**
It provides an open-source browser library and the test servers, and needs no API key.

**Why does it differ from other speed test sites?**
They use other servers, data sizes and calculations. Compare spots within this app, not across tools.

**Does it work offline?**
The page opens on the local network, but a measurement needs internet.

**Why 3D and not a table?**
You can see at a glance where the slow spot is. The page also lists every value as text.
