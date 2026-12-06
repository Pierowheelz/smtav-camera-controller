// REQUIRED: Camera Username/Password
const username = "admin";
const password = "admin";

// Helper variable for camera endpoints (optionally, define these in your deviceMapper). Set cameraRight to null for a single camera.
const cameraLeft = "http://192.168.1.1/cgi-bin/ptzctrl.cgi";
const cameraRight = "http://192.168.1.2/cgi-bin/ptzctrl.cgi";

// Pan/tilt speed at full stick travel
const maxSpeed = 4;

// Fine control: a light stick push pulses the slowest speed on and off, to move slower than the camera's slowest speed
const fineControl = true;

// REQUIRED: Map your controls to device actions
const deviceMapper = {
    "STICK_L_HORIZ": {
        url: cameraLeft,
        shared: "STICK_L_VERT",
        negative: "left",
        positive: "right",
        maxPanSpeed: maxSpeed,
        maxTiltSpeed: 0,
        zero: "ptzstop",
        negativeShared: {
            negative: "leftup",
            positive: "leftdown"
        },
        positiveShared: {
            negative: "rightup",
            positive: "rightdown"
        },
    },
    "STICK_L_VERT": {
        url: cameraLeft,
        shared: "STICK_L_HORIZ",
        negative: "up",
        positive: "down",
        maxPanSpeed: 0,
        maxTiltSpeed: maxSpeed,
        zero: "ptzstop",
        negativeShared: {
            negative: "leftup",
            positive: "rightup"
        },
        positiveShared: {
            negative: "leftdown",
            positive: "rightdown"
        },
    },
    "STICK_R_HORIZ": {
        url: cameraRight,
        shared: "STICK_R_VERT",
        negative: "left",
        positive: "right",
        maxPanSpeed: maxSpeed,
        maxTiltSpeed: 0,
        zero: "ptzstop",
        negativeShared: {
            negative: "leftup",
            positive: "leftdown"
        },
        positiveShared: {
            negative: "rightup",
            positive: "rightdown"
        },
    },
    "STICK_R_VERT": {
        url: cameraRight,
        shared: "STICK_R_HORIZ",
        negative: "up",
        positive: "down",
        maxPanSpeed: 0,
        maxTiltSpeed: maxSpeed,
        zero: "ptzstop",
        negativeShared: {
            negative: "leftup",
            positive: "rightup"
        },
        positiveShared: {
            negative: "leftdown",
            positive: "rightdown"
        },
    },
    "TRIGGER_L": {
        url: cameraLeft,
        positive: "zoomin",
        negative: "",
        maxPanSpeed: 5, // Also used for Zoom speed
        maxTiltSpeed: 0,
        zero: "zoomstop",
    },
    "BUMPER_L": {
        url: cameraLeft,
        buttonDown: "zoomout",
        buttonUp: "zoomstop",
        buttonSpeed: 4,
    },
    "TRIGGER_R": {
        url: cameraRight,
        positive: "zoomin",
        negative: "",
        maxPanSpeed: 5, // Also used for Zoom speed
        maxTiltSpeed: 0,
        zero: "zoomstop",
    },
    "BUMPER_R": {
        url: cameraRight,
        buttonDown: "zoomout",
        buttonUp: "zoomstop",
        buttonSpeed: 4,
    },
    "B": {
        url: [
            cameraLeft,
            cameraRight,
        ],
        buttonDown: [
            "ptzstop",
            "zoomstop"
        ],
    },
    // OPTIONAL: Hold a button to multiply every stick's pan/tilt speed (zoom and focus are unaffected).
    // "A": {
    //     speedMultiplier: 2,
    // },
    "DPAD_HORIZ": {
        url: [
            cameraLeft,
            cameraRight,
        ],
        positive: "lock_mfocus",
        negative: "unlock_mfocus",
        maxPanSpeed: 1, // Also used for Zoom/Focus speed
        maxTiltSpeed: 0,
        zero: "",
    },
    "DPAD_VERT": {
        url: [
            cameraLeft,
            cameraRight,
        ],
        positive: "focusout",
        negative: "focusin",
        maxPanSpeed: 2, // Also used for Zoom/Focus speed
        maxTiltSpeed: 0,
        zero: "focusstop",
    },
};

module.exports = { username, password, fineControl, deviceMapper };
