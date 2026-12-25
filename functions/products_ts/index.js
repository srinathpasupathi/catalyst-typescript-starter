'use strict';
// The one JavaScript file that is written by hand. Everything else is in ../../src.
// Source maps must be on before the bundle is loaded. Then stack traces name the .ts files and lines.
process.setSourceMapsEnabled(true);
module.exports = require('./build/handler.js').handler;
