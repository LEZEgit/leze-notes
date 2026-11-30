# LEZE Notes v1: stack options (revised)

Input for `/speckit.plan`.

**What changed since the first draft:** Claude writes the code, so the language barely matters. The real constraint is that **there is no Mac**. Native iOS apps (Swift) can only be built with Xcode, which only runs on macOS. That flips the recommendation.

Constraints, in order of weight:
1. **No Mac.** Build, sign and install on the iPhone without one, and still be able to iterate quickly.
2. **Polish** at Apple Notes level (FR-050). Polish comes from iteration: tweak spacing, look at it on the phone, repeat. A slow loop kills polish.
3. **Live inline Markdown editor** (FR-002), the hardest UI piece.
4. Six weeks. Desktop and Android later.

## The feedback loop decides it

| | Change → see it on your iPhone | Can Claude check UI itself? | Setup without a Mac |
|---|---|---|---|
| **A. Native SwiftUI via cloud macOS CI** | Push → CI build (~10–15 min) → TestFlight processing (~10–30 min) → install. **20–45 min per tweak**, no simulator, no live reload | No (no simulator on Linux) | Possible but fiddly: signing via CI scripts or Xcode Cloud, debugging blind from logs |
| **B. Expo (React Native) + EAS** | Save → **live reload on the phone in ~1–2 s** over the network | Partly: screens run in a browser (react-native-web) and the editor is web code, so Claude can screenshot both | Designed for it: EAS cloud builds handle signing and certificates, no Mac at any step |
| **C. Tauri 2 mobile** | iOS builds need Xcode, so same Mac problem as A | Partly | Effectively needs a Mac |
| **D. Flutter** | Live reload needs a locally built app, and the iOS build needs a Mac (or CI like A) | Partly | Like A for iOS |

## Recommendation: B, Expo (React Native, TypeScript) with EAS

**Why:**
- **Fastest iteration with no Mac.** You run the dev server and point your iPhone at it; every change appears on the phone in seconds. That loop is what makes polish possible.
- **Polish is still very achievable.** Expo Router / react-navigation's native stack uses the real iOS navigation controller (large titles, swipe-back, native sheets), and haptics, blur, SF Symbols and Dynamic Type are all available. The "Apple Notes look" is mostly typography, spacing and restraint, which is fully in our hands. The honest gap vs SwiftUI: a few system behaviors need more care (keyboard handling, text selection inside the editor).
- **The editor is the same answer either way.** The best live-preview Markdown editor on any platform is CodeMirror 6 (Obsidian uses it). In Expo it runs in a WebView. Claude can develop and test it in a desktop browser, then it drops into the app.
- **It pays off later.** The TypeScript sync engine and the CodeMirror editor can be reused in a future desktop app (Tauri or Electron), and Android comes almost free. With Swift, both would be rewrites.

**What you give up:** the last ~10% of native feel that SwiftUI gives for free, and a bit of startup speed. If a specific screen ever feels off, Expo allows writing that one piece natively (a Swift "native module"), built by EAS in the cloud.

## What you'll need

- **An iPhone and a computer** (Windows/Linux is fine) on the same Wi-Fi to run the dev server. Claude can also run it in the cloud with a tunnel, so the phone connects over the internet.
- **Weeks 1–2: free.** Start in **Expo Go** (a free App Store app) as long as we only use modules it includes (SQLite, file system, secure storage/Keychain, image picker, clipboard, WebView all are).
- **From about week 3: Apple Developer Program, $99/year.** It's needed for a "development build" with our own native config, and for TestFlight. This is unavoidable for any iOS app you install long-term on your phone, whatever the stack.
- **An Expo account** (free tier includes a monthly quota of cloud builds, plenty for one developer).

## Building blocks

- **App framework:** Expo SDK (current stable) + Expo Router + TypeScript.
- **Editor:** CodeMirror 6 with a live-preview extension, in `react-native-webview`, talking to the app through a small message bridge (load note, content changed, insert image).
- **Local DB:** `expo-sqlite` for the index, sync base state and op queue, plus **FTS5** full-text search *(verify FTS5 is enabled in week 1)*.
- **Files:** `expo-file-system` for notes and images in the app sandbox.
- **Credentials:** `expo-secure-store` (iOS Keychain), which satisfies FR-040.
- **Images:** `expo-image-picker` (Photos + camera), `expo-clipboard` (paste screenshots), `expo-image-manipulator` (resize/convert, FR-062).
- **S3/R2 client:** a small hand-written SigV4 signer on `fetch` using `@noble/hashes` (pure JS, works in React Native's Hermes engine). Only List, Get, Put, Delete and Copy are needed.
- **Tests:** the sync decision table (sync-model §3) as pure TypeScript functions with table-driven Jest tests, which run anywhere, including in Claude's cloud container. Plus integration tests against MinIO (a local S3 emulator) and a scratch R2 bucket.

## Rough six-week shape

1. Setup (Expo Go on your phone), CodeMirror live-preview spike in the WebView, R2 spike (conditional PUT)
2. Local storage, folder tree, collapsible sidebar, note list
3. Editor integration and polish; Apple Developer account, first development build
4. Sync engine (decision table, queue), conflicts UI, images
5. Search, settings/onboarding, trash; Google Drive if ahead
6. Polish and daily use (SC-001 needs 2 weeks of daily use, so start using it by the end of week 4); TestFlight build

## If you get a Mac later

Nothing is lost. The Expo app keeps working, and a Mac only adds a local simulator and faster native debugging.
