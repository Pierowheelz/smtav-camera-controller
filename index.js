const { prepare } = require('./src/setup');

prepare(process.argv.slice(2)).then(
    () => require('./src/app'),
    (e) => {
        console.error(e.message);
        process.exitCode = 1;
    },
);
