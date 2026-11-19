const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { shapeAxes, axesChanged } = require('../src/axes');
const { CameraLink, ptzQuery } = require('../src/CameraLink');
const { buildControls } = require('../src/Control');
const { deviceMapper: defaultDevices } = require('../cameras-default');

const TUNING = { sharedDeadzone: 0.1, speedHysteresis: 0.2, pulsePeriodMs: 250, pulseMinOnMs: 40 };
const LEFT_CAM = 'http://192.168.1.1/cgi-bin/ptzctrl.cgi';
const RIGHT_CAM = 'http://192.168.1.2/cgi-bin/ptzctrl.cgi';
const AXIS_CONFIG = { axes: ['STICK_L_HORIZ', 'STICK_L_VERT', 'TRIGGER_L'], triggers: ['TRIGGER_L'], deadzone: 0.04, exponent: 1.5 };

const rig = () => {
    const sent = [];
    const link = { send: (url, query) => sent.push(`${url === LEFT_CAM ? 'L' : 'R'} ${query}`) };
    const devices = structuredClone(defaultDevices);
    const controls = buildControls(devices, link, TUNING);
    const update = (rates) => controls.forEach((c) => c.update(rates));
    return { sent, update };
};

test('a controller at rest stops producing axis events', () => {
    const rest = shapeAxes([0, 0, -1], AXIS_CONFIG);
    assert.equal(axesChanged(rest, shapeAxes([0, 0, -1], AXIS_CONFIG), 0.05), false);
});

test('a held stick produces no new axis events until it moves past the noise threshold', () => {
    const held = shapeAxes([0.6, 0, -1], AXIS_CONFIG);
    assert.equal(axesChanged(held, shapeAxes([0.61, 0, -1], AXIS_CONFIG), 0.05), false);
    assert.equal(axesChanged(held, shapeAxes([0.7, 0, -1], AXIS_CONFIG), 0.05), true);
});

test('leaving or entering the deadzone always produces an axis event', () => {
    const rest = shapeAxes([0, 0, -1], AXIS_CONFIG);
    const nudge = shapeAxes([0.12, 0, -1], AXIS_CONFIG);
    assert.equal(axesChanged(rest, nudge, 0.05), true);
    assert.equal(axesChanged(nudge, rest, 0.05), true);
});

test('trigger response curves from its resting position, not from half-pull', () => {
    const quarter = shapeAxes([0, 0, -0.5], AXIS_CONFIG).TRIGGER_L;
    const threeQuarter = shapeAxes([0, 0, 0.5], AXIS_CONFIG).TRIGGER_L;
    assert.equal(shapeAxes([0, 0, -1], AXIS_CONFIG).TRIGGER_L, 0);
    assert.equal(shapeAxes([0, 0, 0], AXIS_CONFIG).TRIGGER_L, 0);
    assert.ok(quarter < 0.25 && threeQuarter < 0.75 && threeQuarter - quarter > 0.5, `${quarter} ${threeQuarter}`);
});

test('holding a stick sends one command, releasing sends one stop', () => {
    const { sent, update } = rig();
    update({ STICK_L_HORIZ: 0.8, STICK_L_VERT: 0 });
    update({ STICK_L_HORIZ: 0.8, STICK_L_VERT: 0 });
    update({ STICK_L_HORIZ: 0.81, STICK_L_VERT: 0 });
    update({ STICK_L_HORIZ: 0, STICK_L_VERT: 0 });
    assert.deepEqual(sent, ['L right&3', 'L ptzstop']);
});

test('a speed boundary does not chatter when the stick hovers on it', () => {
    const { sent, update } = rig();
    [0.36, 0.39, 0.36, 0.39, 0.37, 0.4].forEach((rate) => update({ STICK_L_HORIZ: rate }));
    assert.deepEqual(sent, ['L right&1']);
    update({ STICK_L_HORIZ: 0.45 });
    assert.deepEqual(sent, ['L right&1', 'L right&2']);
});

test('vertical moves put the tilt speed in the tilt position', () => {
    const { sent, update } = rig();
    update({ STICK_L_VERT: -0.8 });
    update({ STICK_L_VERT: -0.8, STICK_L_HORIZ: 0.5 });
    assert.deepEqual(sent, ['L up&1&3', 'L rightup&2&3']);
});

test('a small sideways drift does not turn a vertical move into a diagonal', () => {
    const { sent, update } = rig();
    update({ STICK_L_VERT: 0.8, STICK_L_HORIZ: 0.06 });
    assert.deepEqual(sent, ['L down&1&3']);
});

test('a light push crawls by pulsing speed 1', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { sent, update } = rig();
    update({ STICK_L_HORIZ: -0.1 });
    assert.deepEqual(sent, ['L left&1']);
    t.mock.timers.tick(100);
    assert.deepEqual(sent, ['L left&1', 'L ptzstop']);
    t.mock.timers.tick(150);
    assert.deepEqual(sent, ['L left&1', 'L ptzstop', 'L left&1']);
    update({ STICK_L_HORIZ: 0 });
    t.mock.timers.tick(1000);
    assert.deepEqual(sent, ['L left&1', 'L ptzstop', 'L left&1', 'L ptzstop']);
});

test('a quick tap moves only for as long as the stick is out', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { sent, update } = rig();
    update({ STICK_L_HORIZ: 0.15 });
    t.mock.timers.tick(20);
    update({ STICK_L_HORIZ: 0 });
    t.mock.timers.tick(1000);
    assert.deepEqual(sent, ['L right&1', 'L ptzstop']);
});

test('pushing harder out of a crawl switches to a steady speed', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { sent, update } = rig();
    update({ STICK_L_HORIZ: 0.1 });
    update({ STICK_L_HORIZ: 0.9 });
    t.mock.timers.tick(1000);
    assert.deepEqual(sent, ['L right&1', 'L right&4']);
});

test('a light trigger pull zooms by pulsing', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { sent, update } = rig();
    update({ TRIGGER_R: 0.1 });
    t.mock.timers.tick(124);
    assert.deepEqual(sent, ['R zoomin&1']);
    t.mock.timers.tick(1);
    assert.deepEqual(sent, ['R zoomin&1', 'R zoomstop']);
});

test('d-pad focus lock has no stop action, so it is sent once per press', () => {
    const { sent, update } = rig();
    update({ DPAD_HORIZ: 1 });
    update({ DPAD_HORIZ: 0 });
    update({ DPAD_HORIZ: 1 });
    assert.deepEqual(sent, ['L lock_mfocus&1', 'R lock_mfocus&1', 'L lock_mfocus&1', 'R lock_mfocus&1']);
});

const fakeCamera = () => {
    const requests = [];
    const pending = [];
    const fetchImpl = (url, init) => {
        requests.push({ url: url.split('?ptzcmd&')[1], init });
        return new Promise((resolve) => pending.push(() => resolve({ status: 200 })));
    };
    const respond = async () => {
        pending.shift()();
        await new Promise((resolve) => setImmediate(resolve));
    };
    const link = new CameraLink({ username: 'admin', password: 'pw', fetchImpl, log: { log() {}, warn() {} } });
    return { link, requests, respond };
};

test('a stop is never overtaken, and stale moves are dropped while a request is in flight', async () => {
    const { link, requests, respond } = fakeCamera();
    ['left&1', 'left&2', 'left&3', 'ptzstop'].forEach((q) => link.send(LEFT_CAM, q));
    assert.deepEqual(requests.map((r) => r.url), ['left&1']);
    await respond();
    assert.deepEqual(requests.map((r) => r.url), ['left&1', 'ptzstop']);
});

test('zoom commands do not wait behind pan/tilt commands', () => {
    const { link, requests } = fakeCamera();
    link.send(LEFT_CAM, 'left&1');
    link.send(LEFT_CAM, 'zoomin&3');
    assert.deepEqual(requests.map((r) => r.url), ['left&1', 'zoomin&3']);
});

test('requests carry basic auth', () => {
    const { link, requests } = fakeCamera();
    link.send(RIGHT_CAM, 'home');
    assert.equal(requests[0].init.headers.Authorization, `Basic ${btoa('admin:pw')}`);
});

test('a pan-only speed is not padded with a tilt speed', () => {
    assert.equal(ptzQuery('left', 3, 0), 'left&3');
    assert.equal(ptzQuery('zoomstop'), 'zoomstop');
    assert.equal(ptzQuery('up', 0, 2), 'up&1&2');
});
