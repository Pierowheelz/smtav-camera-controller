// Both functions are injected into the Puppeteer page as source text, so they must not reference anything outside themselves.

function shapeAxes(raw, { axes, triggers, deadzone, triggerDeadzone, exponent }) {
    const shaped = {};
    axes.forEach((key, index) => {
        let value = Math.max(-1, Math.min(1, raw[index] ?? 0));
        if (triggers.includes(key)) {
            // Triggers travel -1 (rest) to 1, but some pads report exactly 0 until the trigger is first pulled.
            const pull = (0 === value) ? 0 : (value + 1) / 2;
            // Rescaled past the deadzone so the zoom starts from its slowest speed instead of jumping in.
            value = Math.max(0, pull - triggerDeadzone) / (1 - triggerDeadzone);
        }
        value = Math.sign(value) * Math.pow(Math.abs(value), exponent);
        value = Math.round(value * 100) / 100;
        const zone = triggers.includes(key) ? 0 : deadzone;
        shaped[key] = (Math.abs(value) < zone) ? 0 : value;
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
