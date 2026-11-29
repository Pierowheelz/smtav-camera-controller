const puppeteer = require('puppeteer');
const EventEmitter = require('events').EventEmitter;
const { shapeAxes, axesChanged } = require('./axes');

let buttons, axes, triggers, deadzone, triggerDeadzone, noise, exponent;

class GameController {
    constructor() {
        this.eventEmitter = new EventEmitter();
        this.POLL_INTERVAL_MS = 10;
        this.DEBOUNCE_MS = 40;
    }

    on(event, cb) {
        this.eventEmitter.on(event, cb);
    }
    
    loadController() {
        const controller = require('../controller');
        buttons = controller.buttons;
        axes = controller.axes;
        triggers = controller.triggers;
        deadzone = controller.deadzone;
        triggerDeadzone = controller.triggerDeadzone ?? 0.15;
        noise = controller.noise;
        exponent = controller.exponent;
    }
    
    loadDefaultController() {
        const controller = require('./controller-setup');
        buttons = controller.buttons;
        axes = controller.axes;
        triggers = controller.triggers;
        deadzone = controller.deadzone;
        triggerDeadzone = controller.triggerDeadzone ?? 0.15;
        noise = controller.noise;
        exponent = controller.exponent;
    }

    async init() {
        const browser = await puppeteer.launch();
        const page = await browser.newPage();

        // Expose a handler to the page
        await page.exposeFunction('sendEventToProcessHandle', (event, msg) => {
            this.eventEmitter.emit(event, msg);
        });

        await page.exposeFunction('consoleLog', (e) => {
            console.log(e);
        });

        await page.evaluate(`window.shapeAxes = ${shapeAxes}; window.axesChanged = ${axesChanged};`);

        await page.evaluate(({ buttonMap, axisConfig, noise, pollMs, debounceMs }) => {
            const pads = {};

            window.addEventListener("gamepadconnected", (e) => {
                const index = e.gamepad.index;
                const pad = { lastAxes: null, pressed: {}, releasedAt: {} };
                pads[index] = pad;
                window.sendEventToProcessHandle('connected');

                pad.interval = setInterval(() => {
                    const gp = navigator.getGamepads()[index];
                    if (!gp) {
                        return;
                    }

                    const axes = window.shapeAxes(gp.axes, axisConfig);
                    if (window.axesChanged(pad.lastAxes, axes, noise)) {
                        pad.lastAxes = axes;
                        window.sendEventToProcessHandle('axis', axes);
                    }

                    const now = performance.now();
                    gp.buttons.forEach((button, i) => {
                        const name = buttonMap[i];
                        if (!name) {
                            return;
                        }
                        if (button.pressed) {
                            delete pad.releasedAt[name];
                            if (!pad.pressed[name]) {
                                pad.pressed[name] = true;
                                window.sendEventToProcessHandle('buttonDown', name);
                            }
                        } else if (pad.pressed[name]) {
                            pad.releasedAt[name] ??= now;
                            if (now - pad.releasedAt[name] >= debounceMs) {
                                pad.pressed[name] = false;
                                delete pad.releasedAt[name];
                                window.sendEventToProcessHandle('buttonUp', name);
                            }
                        }
                    });
                }, pollMs);
            });

            window.addEventListener("gamepaddisconnected", (e) => {
                const pad = pads[e.gamepad.index];
                clearInterval(pad?.interval);
                Object.keys(pad?.pressed ?? {})
                    .filter((name) => pad.pressed[name])
                    .forEach((name) => window.sendEventToProcessHandle('buttonUp', name));
                delete pads[e.gamepad.index];
                window.sendEventToProcessHandle('disconnected');
                window.consoleLog("Gamepad disconnected at index " + e.gamepad.index);
            });
        }, {
            buttonMap: buttons,
            axisConfig: { axes, triggers, deadzone, triggerDeadzone, exponent },
            noise,
            pollMs: this.POLL_INTERVAL_MS,
            debounceMs: this.DEBOUNCE_MS,
        });
    }
}

module.exports = GameController;
