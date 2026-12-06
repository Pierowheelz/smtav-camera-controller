const GameController = require('./GameController');
const { CameraLink, ptzQuery } = require('./CameraLink');
const { ControlSet } = require('./Control');

const { username, password, deviceMapper, fineControl = true } = require('../cameras');

const TUNING = {
    sharedDeadzone: 0.1, // Deadzone for moving diagonally (0 = 0%, 0.5 = 50%, 1 = 100%)
    speedHysteresis: 0.2, // How far past a speed boundary the stick must go before the speed changes (in speed units)
    pulsePeriodMs: fineControl ? 250 : 0, // Speeds below 1 pulse speed 1 on and off over this period. 0 disables pulsing.
    pulseMinOnMs: 40, // Shortest pulse sent to the camera
};

const link = new CameraLink({ username, password });
const controls = new ControlSet( deviceMapper, link, TUNING );

const args = process.argv.slice(2);

const init = async () => {
    const gameController = new GameController();
    
    // (maybe) run in config mode
    const configMode = args[0] ?? "";
    if( '--config' === configMode ){
        gameController.loadDefaultController();
        await gameController.init();
        gameController.on( 'buttonDown', ( inputName ) => {
            console.log( "Button: ", inputName );
        } );
        gameController.on( 'axis', ( e ) => {
            let axes_map = {};
            Object.keys(e).forEach((inputName) => {
                const rate = e[inputName] ?? 0;
                axes_map[inputName] = rate;
            });
            console.log( "AXIS: ", axes_map );
        } );
        gameController.on( 'log', (msg) => console.warn(msg) );
        return;
    }
    
    // Run in regular operation mode
    gameController.loadController();
    await gameController.init();
    
    gameController.on( 'buttonDown', ( e ) => {
        try{
            gotButtonDown( e );
        } catch( e ){
            console.error( "Error controller Event Handler", e );
        }
    } );
    gameController.on( 'buttonUp', ( e ) => {
        try{
            gotButtonUp( e );
        } catch( e ){
            console.error( "Error controller Event Handler", e );
        }
    } );
    gameController.on( 'axis', ( e ) => {
        try{
            controls.axis( e );
        } catch( e ){
            console.error( "Error controller Event Handler", e );
        }
    } );
    gameController.on( 'disconnected', () => controls.stopAll() );
    gameController.on( 'log', (msg) => console.warn(msg) );
};

const buttonCommand = ( button, phase ) => {
    const device = deviceMapper[button] ?? null;
    if( null === device ){
        return;
    }
    const urls = [ device.url ].flat().filter( Boolean );
    const actions = [ device[phase] ].flat().filter( Boolean );
    urls.forEach( url => {
        actions.forEach( action => link.send( url, ptzQuery( action, device.buttonSpeed ) ) );
    } );
};
const gotButtonDown = ( button ) => {
    buttonCommand( button, 'buttonDown' );
    controls.buttonDown( button );
};
const gotButtonUp = ( button ) => {
    buttonCommand( button, 'buttonUp' );
    controls.buttonUp( button );
};

init();
