const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { prepare, parseCameraUrl, renderCameras } = require('../src/setup');

const REPO = path.join(__dirname, '..');

const project = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'camera-setup-'));
    ['cameras-default.js', 'controller-default.js'].forEach((file) => fs.copyFileSync(path.join(REPO, file), path.join(root, file)));
    fs.mkdirSync(path.join(root, 'node_modules', 'puppeteer'), { recursive: true });
    fs.writeFileSync(path.join(root, 'node_modules', 'puppeteer', 'index.js'), '');
    return root;
};

const run = async (root, answers, args = []) => {
    const input = Object.assign(new PassThrough(), { isTTY: true });
    const output = new PassThrough();
    let printed = '';
    output.on('data', (chunk) => printed += chunk);
    input.end(answers.map((answer) => answer + '\n').join(''));
    await prepare(args, { root, input, output });
    return printed;
};

const load = (file) => {
    const loaded = require(file);
    delete require.cache[file];
    return loaded;
};

test('camera addresses become PTZ control URLs', () => {
    assert.equal(parseCameraUrl(' 192.168.1.50 '), 'http://192.168.1.50/cgi-bin/ptzctrl.cgi');
    assert.equal(parseCameraUrl('192.168.1.50:8080'), 'http://192.168.1.50:8080/cgi-bin/ptzctrl.cgi');
    assert.equal(parseCameraUrl('https://cam.local/custom.cgi'), 'https://cam.local/custom.cgi');
    assert.throws(() => parseCameraUrl(''), /Enter an IP address/);
    assert.throws(() => parseCameraUrl('not a host'), /not a valid/);
    assert.throws(() => parseCameraUrl('ftp://192.168.1.50'), /http:\/\//);
    ['192.168.1', '192.168.001.010', '30', 'http://10.0.0:8080'].forEach((typo) => {
        assert.throws(() => parseCameraUrl(typo), /not a valid IP address/, typo);
    });
});

test('a first run asks for camera settings and writes both configs', async () => {
    const root = project();
    await run(root, ['2', '10.0.0.1', '10.0.0.2', 'operator', 'pa$$&word', '8', 'n']);

    const cameras = load(path.join(root, 'cameras.js'));
    assert.equal(cameras.username, 'operator');
    assert.equal(cameras.password, 'pa$$&word');
    assert.equal(cameras.fineControl, false);
    assert.equal(cameras.deviceMapper.STICK_L_HORIZ.url, 'http://10.0.0.1/cgi-bin/ptzctrl.cgi');
    assert.equal(cameras.deviceMapper.STICK_R_VERT.url, 'http://10.0.0.2/cgi-bin/ptzctrl.cgi');
    assert.equal(cameras.deviceMapper.STICK_L_HORIZ.maxPanSpeed, 8);
    assert.equal(cameras.deviceMapper.STICK_R_VERT.maxTiltSpeed, 8);
    assert.equal(cameras.deviceMapper.TRIGGER_L.maxPanSpeed, 5, 'zoom speed is not the stick speed');
    assert.deepEqual(load(path.join(root, 'controller.js')), load(path.join(root, 'controller-default.js')));
});

test('defaults are accepted with Enter, and one camera leaves the right-hand controls unassigned', async () => {
    const root = project();
    await run(root, ['1', '10.0.0.1', '', '', '', '']);

    const cameras = load(path.join(root, 'cameras.js'));
    assert.deepEqual([cameras.username, cameras.password, cameras.fineControl], ['admin', 'admin', true]);
    assert.equal(cameras.deviceMapper.STICK_L_HORIZ.maxPanSpeed, 4);
    assert.equal(cameras.deviceMapper.STICK_R_HORIZ.url, null);
    assert.deepEqual(cameras.deviceMapper.B.url, ['http://10.0.0.1/cgi-bin/ptzctrl.cgi', null]);
});

test('invalid answers are asked again', async () => {
    const root = project();
    const printed = await run(root, ['3', '1', '', '10.0.0.1', '', '', '0', '11', '4.5', '6', 'maybe', 'y']);

    assert.match(printed, /Enter 1 or 2/);
    assert.match(printed, /Enter an IP address/);
    assert.equal(printed.match(/Enter a whole number from 1 to 10/g).length, 3);
    assert.match(printed, /Enter y or n/);
    assert.equal(load(path.join(root, 'cameras.js')).deviceMapper.STICK_L_HORIZ.maxPanSpeed, 6);
});

test('running out of input cancels setup without writing cameras.js', async () => {
    const root = project();
    await assert.rejects(run(root, ['2', '10.0.0.1']), /Setup cancelled/);
    assert.equal(fs.existsSync(path.join(root, 'cameras.js')), false);
});

test('a valid config starts without any questions', async () => {
    const root = project();
    await run(root, ['1', '10.0.0.1', '', '', '', '']);
    const before = fs.readFileSync(path.join(root, 'cameras.js'), 'utf8');

    const printed = await run(root, []);
    assert.equal(printed, '');
    assert.equal(fs.readFileSync(path.join(root, 'cameras.js'), 'utf8'), before);
});

test('a broken config is backed up and replaced', async () => {
    const root = project();
    fs.writeFileSync(path.join(root, 'cameras.js'), 'module.exports = {');
    fs.writeFileSync(path.join(root, 'controller.js'), 'module.exports = {};');

    const printed = await run(root, ['1', '10.0.0.1', '', '', '', '']);
    assert.match(printed, /cameras.js could not be loaded/);
    assert.match(printed, /controller.js is missing required settings/);
    const backups = fs.readdirSync(root).filter((file) => file.endsWith('.bak')).sort();
    assert.equal(backups.length, 2);
    assert.equal(fs.readFileSync(path.join(root, backups[0]), 'utf8'), 'module.exports = {');
    assert.equal(load(path.join(root, 'cameras.js')).deviceMapper.STICK_L_HORIZ.url, 'http://10.0.0.1/cgi-bin/ptzctrl.cgi');
});

test('--setup asks again even when the config is valid', async () => {
    const root = project();
    await run(root, ['1', '10.0.0.1', '', '', '', '']);
    await run(root, ['1', '10.0.0.9', '', '', '', ''], ['--setup']);
    assert.equal(load(path.join(root, 'cameras.js')).deviceMapper.STICK_L_HORIZ.url, 'http://10.0.0.9/cgi-bin/ptzctrl.cgi');
});

test('setup refuses to wait for answers when nobody is at a terminal', async () => {
    const root = project();
    const input = new PassThrough();
    await assert.rejects(prepare([], { root, input, output: new PassThrough() }), /Run `npm start` in a terminal/);
});

test('every setting the wizard fills in exists in the default cameras file', () => {
    const template = fs.readFileSync(path.join(REPO, 'cameras-default.js'), 'utf8');
    const settings = { username: 'u', password: 'p', cameraLeft: 'l', cameraRight: null, maxSpeed: 3, fineControl: false };
    assert.doesNotThrow(() => renderCameras(template, settings));
    assert.throws(() => renderCameras(template, { minSpeed: 1 }), /no longer defines "const minSpeed"/);
});
