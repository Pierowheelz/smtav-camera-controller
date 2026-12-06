// Runs before the app loads, so it may only use Node built-ins: puppeteer might not be installed yet.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PTZ_PATH = '/cgi-bin/ptzctrl.cgi';
const MAX_SPEED_LIMIT = 10;

const CONFIGS = {
    cameras: {
        file: 'cameras.js',
        template: 'cameras-default.js',
        isValid: (c) => 'string' === typeof c.username && 'string' === typeof c.password && 'object' === typeof c.deviceMapper && null !== c.deviceMapper,
    },
    controller: {
        file: 'controller.js',
        template: 'controller-default.js',
        isValid: (c) => 'object' === typeof c.buttons && null !== c.buttons && Array.isArray(c.axes),
    },
};

// Returns why the config can't be used, or null when it can.
const configProblem = (root, { file, isValid }) => {
    const fullPath = path.join(root, file);
    if (!fs.existsSync(fullPath)) {
        return `${file} does not exist`;
    }
    try {
        return isValid(require(fullPath)) ? null : `${file} is missing required settings`;
    } catch (e) {
        return `${file} could not be loaded: ${e.message}`;
    } finally {
        delete require.cache[fullPath];
    }
};

const writeConfig = (root, file, source, log) => {
    const fullPath = path.join(root, file);
    if (fs.existsSync(fullPath)) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backup = `${file}.${stamp}.bak`;
        fs.renameSync(fullPath, path.join(root, backup));
        log(`Moved the old ${file} to ${backup}`);
    }
    fs.writeFileSync(fullPath, source);
    log(`Wrote ${file}`);
};

const ensureDependencies = (root, log) => {
    try {
        require.resolve('puppeteer', { paths: [root] });
        return;
    } catch {}
    log('Installing dependencies with npm install. This downloads Chrome, so it can take a few minutes.');
    const result = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit' });
    if (0 !== result.status) {
        throw new Error('npm install failed. Fix the error above, then run `npm install` and `npm start` again.');
    }
};

// Accepts "192.168.1.5", "192.168.1.5:8080" or a full URL. A bare host gets the PTZ control path.
const parseCameraUrl = (text) => {
    const trimmed = text.trim();
    if (!trimmed) {
        throw new Error('Enter an IP address or URL.');
    }
    const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
    let url;
    try {
        url = new URL(hasScheme ? trimmed : `http://${trimmed}`);
    } catch {
        throw new Error(`"${trimmed}" is not a valid IP address or URL.`);
    }
    // URL quietly turns "192.168.1" into 192.168.0.1 and reads "010" as octal, so numeric hosts must already be exact.
    const typedHost = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/:?#]/)[0];
    if (/^[\d.]+$/.test(typedHost) && typedHost !== url.hostname) {
        throw new Error(`"${typedHost}" is not a valid IP address. Use four numbers from 0 to 255, like 192.168.1.10.`);
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('Camera URLs must start with http:// or https://.');
    }
    if ('/' === url.pathname) {
        url.pathname = PTZ_PATH;
    }
    return url.href;
};

const parseChoice = (choices, fallback) => (text) => {
    const answer = text.trim() || fallback;
    if (!choices.includes(answer)) {
        throw new Error(`Enter ${choices.join(' or ')}.`);
    }
    return answer;
};

const parseMaxSpeed = (fallback) => (text) => {
    const answer = text.trim() || String(fallback);
    const speed = Number(answer);
    if (!Number.isInteger(speed) || speed < 1 || speed > MAX_SPEED_LIMIT) {
        throw new Error(`Enter a whole number from 1 to ${MAX_SPEED_LIMIT}.`);
    }
    return speed;
};

const parseYesNo = (fallback) => (text) => {
    const answer = text.trim().toLowerCase();
    if ('' === answer) return fallback;
    if (['y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
    throw new Error('Enter y or n.');
};

// Swaps the values of the settings at the top of cameras-default.js, keeping its comments and mappings.
const renderCameras = (template, settings) => Object.entries(settings).reduce((source, [name, value]) => {
    const line = new RegExp(`^const ${name} = .*;$`, 'm');
    if (!line.test(source)) {
        throw new Error(`${CONFIGS.cameras.template} no longer defines "const ${name}"`);
    }
    return source.replace(line, () => `const ${name} = ${JSON.stringify(value)};`);
}, template);

const askCameraSettings = async (input, output) => {
    const rl = readline.createInterface({ input, output });
    rl.on('SIGINT', () => rl.close());
    const lines = rl[Symbol.asyncIterator]();
    const ask = async (prompt, parse) => {
        for (;;) {
            rl.setPrompt(prompt);
            rl.prompt();
            const { value, done } = await lines.next();
            if (done) {
                throw new Error('\nSetup cancelled. Nothing was written.');
            }
            try {
                return parse(value);
            } catch (e) {
                output.write(`  ${e.message}\n`);
            }
        }
    };

    try {
        output.write('\nCamera setup. Press Enter to accept the [default].\n\n');
        const count = await ask('How many cameras? (1 or 2) [2]: ', parseChoice(['1', '2'], '2'));
        const cameraLeft = await ask(
            ('1' === count) ? 'Camera IP address or URL: ' : 'Left camera IP address or URL (left stick, left trigger/bumper): ',
            parseCameraUrl,
        );
        output.write(`  Using ${cameraLeft}\n`);
        const cameraRight = ('1' === count) ? null : await ask('Right camera IP address or URL (right stick, right trigger/bumper): ', parseCameraUrl);
        if (cameraRight) {
            output.write(`  Using ${cameraRight}\n`);
        }
        const username = await ask('Camera username [admin]: ', (text) => text.trim() || 'admin');
        const password = await ask('Camera password [admin]: ', (text) => text || 'admin');
        output.write(`\nMaximum speed is how fast a camera pans and tilts with the stick pushed all the way (1 to ${MAX_SPEED_LIMIT}).\n`);
        const maxSpeed = await ask('Maximum speed [4]: ', parseMaxSpeed(4));
        output.write('\nFine control pulses the camera\'s slowest speed on and off when you push a stick lightly, for moves slower than the camera can normally go.\n');
        const fineControl = await ask('Enable fine control? (Y/n): ', parseYesNo(true));
        return { username, password, cameraLeft, cameraRight, maxSpeed, fineControl };
    } finally {
        rl.close();
    }
};

// Makes sure dependencies and config files exist before the app starts, asking for camera settings when needed.
const prepare = async (args, { root = ROOT, input = process.stdin, output = process.stdout } = {}) => {
    const log = (msg) => output.write(`${msg}\n`);
    ensureDependencies(root, log);

    const controllerProblem = configProblem(root, CONFIGS.controller);
    if (controllerProblem) {
        log(`${controllerProblem}. Using the default controller layout.`);
        writeConfig(root, CONFIGS.controller.file, fs.readFileSync(path.join(root, CONFIGS.controller.template), 'utf8'), log);
    }

    const camerasProblem = configProblem(root, CONFIGS.cameras);
    if (!camerasProblem && !args.includes('--setup')) {
        return;
    }
    if (camerasProblem) {
        log(`${camerasProblem}.`);
    }
    if (!input.isTTY) {
        throw new Error('Camera setup needs answers from you. Run `npm start` in a terminal.');
    }
    const template = fs.readFileSync(path.join(root, CONFIGS.cameras.template), 'utf8');
    const settings = await askCameraSettings(input, output);
    writeConfig(root, CONFIGS.cameras.file, renderCameras(template, settings), log);
    log(`\nSetup complete. Edit ${CONFIGS.cameras.file} to change button mappings, or run \`npm start -- --setup\` to answer these questions again.`);
    log('To start the controller when you log in, run `npm run autostart`.\n');
};

module.exports = { prepare, parseCameraUrl, renderCameras };
