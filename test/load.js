'use strict';
// Apps Script shares one global scope across files. Do the same in Node.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Loads source files (paths under src/) into one fresh global scope. */
function load(...files) {
  const context = vm.createContext({});
  for (const file of files) {
    const full = path.join(__dirname, '..', 'src', file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: full });
  }
  return context;
}

/** Copies a value out of the sandbox so deepStrictEqual can compare it. */
const plain = (value) => JSON.parse(JSON.stringify(value));

module.exports = { load, plain };
