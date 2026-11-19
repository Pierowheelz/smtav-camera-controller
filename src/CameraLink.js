const PAN_TILT_ACTIONS = new Set([
    'up', 'down', 'left', 'right',
    'leftup', 'rightup', 'leftdown', 'rightdown',
    'ptzstop', 'home',
]);

// Commands on the same channel describe the camera's desired state, so only the newest queued one matters.
const channelOf = (action) => {
    if (PAN_TILT_ACTIONS.has(action)) return 'pantilt';
    if (action.startsWith('zoom')) return 'zoom';
    if (action.startsWith('focus')) return 'focus';
    return null;
};

// The CGI reads speeds positionally (action&pan&tilt), so a tilt speed needs a pan speed in front of it.
const ptzQuery = (action, panSpeed, tiltSpeed) => {
    const parts = [action];
    if (tiltSpeed > 0) {
        parts.push(panSpeed > 0 ? panSpeed : 1, tiltSpeed);
    } else if (panSpeed > 0) {
        parts.push(panSpeed);
    }
    return parts.join('&');
};

class CameraLink {
    constructor({ username, password, timeoutMs = 2000, fetchImpl = fetch, log = console }) {
        this.authorization = `Basic ${btoa(username + ':' + password)}`;
        this.timeoutMs = timeoutMs;
        this.fetchImpl = fetchImpl;
        this.log = log;
        this.lanes = new Map();
    }

    // One request in flight per camera channel, so commands can never overtake each other.
    // Resolves once the command has been sent, or dropped in favour of a newer one.
    send(cameraUrl, query) {
        const channel = channelOf(query.split('&')[0]);
        const key = `${cameraUrl} ${channel ?? 'other'}`;
        if (!this.lanes.has(key)) {
            this.lanes.set(key, { busy: false, queue: [] });
        }
        const lane = this.lanes.get(key);
        return new Promise((done) => {
            const command = { url: cameraUrl + '?ptzcmd&' + query, done };
            if (channel) {
                lane.queue.forEach((replaced) => replaced.done());
                lane.queue = [command];
            } else {
                lane.queue.push(command);
            }
            this.pump(lane);
        });
    }

    pump(lane) {
        if (lane.busy || 0 === lane.queue.length) {
            return;
        }
        lane.busy = true;
        const command = lane.queue.shift();
        this.request(command.url).finally(() => {
            lane.busy = false;
            command.done();
            this.pump(lane);
        });
    }

    async request(url) {
        this.log.log('Sending: ', url);
        try {
            const res = await this.fetchImpl(url, {
                headers: { 'Authorization': this.authorization },
                signal: AbortSignal.timeout(this.timeoutMs),
            });
            this.log.log('Status Code:', res.status);
        } catch (e) {
            this.log.warn('Fetch failed: ', e);
        }
    }
}

module.exports = { CameraLink, ptzQuery, channelOf };
