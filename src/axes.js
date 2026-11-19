// Both functions are injected into the Puppeteer page as source text, so they must not reference anything outside themselves.

function shapeAxes(raw, { axes, triggers, deadzone, exponent }) {
    const shaped = {};
    axes.forEach((key, index) => {
        const clamped = Math.max(-1, Math.min(1, raw[index] ?? 0));
        let value = Math.sign(clamped) * Math.pow(Math.abs(clamped), exponent);
        if (triggers.includes(key)) {
            // Triggers travel -1 (rest) to 1, but some pads report exactly 0 until the trigger is first pulled.
            value = (0 === clamped) ? 0 : (value + 1) / 2;
        }
        value = Math.round(value * 100) / 100;
        shaped[key] = (Math.abs(value) < deadzone) ? 0 : value;
    });
    return shaped;
}

function axesChanged(previous, current, noise) {
    if (!previous) {
        return true;
    }
    return Object.keys(current).some((key) => {
        const before = previous[key] ?? 0;
        const now = current[key];
        const startedOrStopped = (0 === before) !== (0 === now);
        return startedOrStopped || Math.abs(now - before) > noise;
    });
}

module.exports = { shapeAxes, axesChanged };
