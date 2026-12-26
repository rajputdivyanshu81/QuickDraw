// Loaded into each server that run.mjs starts.
// So that none stays behind when the test is stopped in the middle
process.on('disconnect', () => process.exit());
// Windows has no signals. This starts the same goodbye as the SIGTERM that Kubernetes sends.
process.on('message', message => { if (message === 'stop') process.emit('SIGTERM'); });
