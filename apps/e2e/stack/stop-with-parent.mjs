// So that no server stays behind when the tests are stopped in the middle
process.on('disconnect', () => process.exit());
