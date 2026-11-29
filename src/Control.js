const { ptzQuery, channelOf } = require('./CameraLink');

// Speed steps are whole numbers from 1 up. Step 0 means "slower than speed 1", which is reached by pulsing speed 1.
const stepBounds = (step) => {
    if (0 === step) return [0, 1];
    if (1 === step) return [1, 1.5];
    return [step - 0.5, step + 0.5];
};

const quantize = (speed, previousStep, maxSpeed, hysteresis) => {
    if (speed <= 0) {
        return null;
    }
    if (null !== previousStep) {
        const [low, high] = stepBounds(previousStep);
        const isTopStep = previousStep === maxSpeed;
        if (speed >= low - hysteresis && (isTopStep || speed < high + hysteresis)) {
            return previousStep;
        }
    }
    return (speed < 1) ? 0 : Math.min(maxSpeed, Math.round(speed));
};

// One stick (two axes sharing a camera) or one single axis (trigger, d-pad), driving one camera channel.
class Control {
    constructor(inputs, deviceMapper, link, tuning) {
        this.inputs = inputs;
        this.devices = inputs.map((name) => deviceMapper[name]);
        this.primary = this.devices[0];
        this.link = link;
        this.tuning = tuning;
        this.maxPan = Math.max(...this.devices.map((d) => d.maxPanSpeed ?? 0));
        this.maxTilt = Math.max(...this.devices.map((d) => d.maxTiltSpeed ?? 0));
        this.panStep = null;
        this.tiltStep = null;
        this.stopQueries = [this.primary.zero].flat().filter(Boolean);
        this.lastSent = this.stopQueries.join(' ');
        this.pulse = null;
    }

    update(rates, speedMultiplier = 1) {
        const motion = this.motion(rates);
        if (!motion) {
            this.stopPulsing();
            this.panStep = null;
            this.tiltStep = null;
            this.send(this.stopQueries);
            return;
        }

        // Zoom and focus reuse maxPanSpeed as their speed, so only pan/tilt gets boosted.
        const boost = ('pantilt' === channelOf(motion.actions[0])) ? speedMultiplier : 1;
        motion.pan *= boost;
        motion.tilt *= boost;
        this.panStep = quantize(motion.pan, this.panStep, Math.floor(this.maxPan * boost), this.tuning.speedHysteresis);
        this.tiltStep = quantize(motion.tilt, this.tiltStep, Math.floor(this.maxTilt * boost), this.tuning.speedHysteresis);
        const steps = [this.panStep, this.tiltStep].filter((step) => null !== step);
        const speedOf = (step) => (null === step) ? 0 : Math.max(1, step);
        const queries = motion.actions.map((action) => ptzQuery(action, speedOf(this.panStep), speedOf(this.tiltStep)));

        const canPulse = this.tuning.pulsePeriodMs > 0 && this.stopQueries.length > 0;
        if (canPulse && steps.every((step) => 0 === step)) {
            this.startPulsing(queries, Math.max(motion.pan, motion.tilt));
        } else {
            this.stopPulsing();
            this.send(queries);
        }
    }

    motion(rates) {
        let active = this.inputs
            .map((name, i) => ({ device: this.devices[i], rate: rates[name] ?? 0 }))
            .filter(({ rate }) => 0 !== rate);
        if (2 === active.length) {
            const minor = (Math.abs(active[0].rate) < Math.abs(active[1].rate)) ? active[0] : active[1];
            if (Math.abs(minor.rate) < this.tuning.sharedDeadzone) {
                active = active.filter((axis) => axis !== minor);
            }
        }
        if (0 === active.length) {
            return null;
        }

        const [first, second] = active;
        let action = (first.rate > 0) ? first.device.positive : first.device.negative;
        if (second) {
            const shared = (first.rate > 0) ? first.device.positiveShared : first.device.negativeShared;
            action = shared?.[(second.rate > 0) ? 'positive' : 'negative'];
        }
        const actions = [action].flat().filter(Boolean);
        if (0 === actions.length) {
            return null;
        }

        return {
            actions,
            pan: Math.max(...active.map(({ device, rate }) => Math.abs(rate) * (device.maxPanSpeed ?? 0))),
            tilt: Math.max(...active.map(({ device, rate }) => Math.abs(rate) * (device.maxTiltSpeed ?? 0))),
        };
    }

    // Moves at speed 1 for part of each period and stops for the rest, averaging out to a speed below 1.
    startPulsing(query, duty) {
        if (!this.pulse) {
            this.pulse = { query, duty };
            this.pulsePhase(true);
            return;
        }
        Object.assign(this.pulse, { query, duty });
        if (this.pulse.on) {
            this.send(query);
        }
    }

    // A phase ends only once its command has reached the camera, so on a slow camera the next start can't replace a queued stop.
    pulsePhase(on) {
        const pulse = this.pulse;
        const { pulsePeriodMs, pulseMinOnMs } = this.tuning;
        const onMs = Math.min(pulsePeriodMs, Math.max(pulseMinOnMs, pulse.duty * pulsePeriodMs));
        const offMs = pulsePeriodMs - onMs;
        pulse.on = on || offMs < pulseMinOnMs;
        const delivered = this.send(pulse.on ? pulse.query : this.stopQueries);
        const elapsed = new Promise((resolve) => {
            pulse.timer = setTimeout(resolve, pulse.on ? onMs : offMs);
        });
        Promise.all([delivered, elapsed]).then(() => {
            if (this.pulse === pulse) {
                this.pulsePhase(!pulse.on);
            }
        });
    }

    stopPulsing() {
        if (this.pulse) {
            clearTimeout(this.pulse.timer);
            this.pulse = null;
        }
    }

    send(queries) {
        const key = queries.join(' ');
        if (key === this.lastSent) {
            return Promise.resolve();
        }
        this.lastSent = key;
        const urls = [this.primary.url].flat().filter(Boolean);
        return Promise.all(urls.flatMap((url) => queries.map((query) => this.link.send(url, query))));
    }
}

const isAxisDevice = (device) => 'positive' in device || 'negative' in device;

const buildControls = (deviceMapper, link, tuning) => {
    const controls = [];
    const grouped = new Set();
    Object.entries(deviceMapper).forEach(([name, device]) => {
        if (grouped.has(name) || !device || !isAxisDevice(device)) {
            return;
        }
        const partner = device.shared;
        const inputs = (partner && deviceMapper[partner] && !grouped.has(partner)) ? [name, partner] : [name];
        inputs.forEach((input) => grouped.add(input));
        controls.push(new Control(inputs, deviceMapper, link, tuning));
    });
    return controls;
};

// All controls plus the held speed-boost buttons, which scale every stick while held.
class ControlSet {
    constructor(deviceMapper, link, tuning) {
        this.deviceMapper = deviceMapper;
        this.controls = buildControls(deviceMapper, link, tuning);
        this.rates = {};
        this.boosts = new Map();
    }

    axis(rates) {
        this.rates = rates;
        this.refresh();
    }

    buttonDown(button) {
        const multiplier = this.deviceMapper[button]?.speedMultiplier;
        if (multiplier > 0) {
            this.boosts.set(button, multiplier);
            this.refresh();
        }
    }

    buttonUp(button) {
        if (this.boosts.delete(button)) {
            this.refresh();
        }
    }

    stopAll() {
        this.rates = {};
        this.boosts.clear();
        this.refresh();
    }

    refresh() {
        const multiplier = Math.max(1, ...this.boosts.values());
        this.controls.forEach((control) => control.update(this.rates, multiplier));
    }
}

module.exports = { Control, ControlSet, buildControls, quantize };
