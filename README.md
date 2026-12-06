SMTAV PTZ Camera Control using an xbox controller
===========
This repo allows control of one or more SMTAV PTZ cameras using a standard xbox controller or other joystick. It does this using the gamepad API in Chrome/Chromium, run using Puppeteer.
 
Note that this only seems to work in Linux. Windows doesn't allow controllers to operate in puppeteer. I also tried deploying this using Electron, which worked on Windows, but only when the window is in focus. Mac OS might work, but is untested.
 
Installation and setup
---
1. Download the repo using `git clone https://github.com/Pierowheelz/smtav-camera-controller.git`.
1. Navigate into the repo using `cd smtav-camera-controller`.
1. Run `npm start`. The first run installs dependencies, creates cameras.js and controller.js from the default files, and asks for:
    - the number of cameras (1 or 2) and their IP addresses or URLs
    - the camera username and password
    - the maximum pan/tilt speed
    - whether to turn on fine control
1. Run the controller setup `node index.js --config` and map out your controller. Edit your controller.js file and name/label your inputs correctly (note: these defaults are based on an 8bitdo xbox-style controller).
1. Edit the cameras.js file to change your button mappings.

To answer the setup questions again, run `npm start -- --setup`. Your old cameras.js is kept as a `.bak` file.

Start on login
---
Run `npm run autostart` to start the controller each time you log in to the desktop (Linux only). It adds an entry to `~/.config/autostart`. The controller's output goes to controller.log in this folder. To stop it starting on login, run `npm run autostart -- --remove`.

Fine control
---
The cameras only accept whole-number speeds, and speed 1 is the slowest. To go slower, a light push on a stick or trigger pulses speed 1 on and off. The harder you push, the longer each pulse lasts. A quick tap moves the camera only while the stick is out of the deadzone, so small taps give small nudges. Push past speed 1 and the camera runs at a steady speed.

To move faster, map a button with `speedMultiplier: 2` in cameras.js (see the commented `"A"` example). While it is held, every stick runs at twice its speed, up to twice its `maxPanSpeed`/`maxTiltSpeed`. Zoom and focus are unaffected.

Set `fineControl` to `false` in cameras.js to turn pulsing off. Tune it with the `TUNING` values at the top of `src/app.js`. Run the tests with `npm test`.

Troubleshooting
---
If the cameras stopped responding after updating, check `username` and `password` in cameras.js. Older versions never actually sent them, so wrong credentials went unnoticed.
 
If nothing displays in the console when pressing buttons on your controller, make sure that you are running in Linux (I recommend Fedora KDE) on a desktop-based operating system and that Chrome and Puppeteer are installed.
 
If inputs are double-triggering or doing strange things, make sure you only have one controller connected.
 
Automation / Deployment
---
This can be automated and deployed by installing Linux onto a mini-pc and configuring this to run `node index.js` on boot.
Consider the following...
1. Automate startup using either Boot on AC power restoration (in the BIOS), or Wake-On-LAN.
1. Make sure that you install a Desktop version of Linux (I couldn't get headless to work).
1. Make sure to use an x86 based PC. I tried but failed to deploy this on a Raspberry Pi.
1. Run `npm run autostart` so the controller starts when the PC logs in. Set the desktop to log in automatically.
