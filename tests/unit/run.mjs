// Runs every unit test file in one process, so the suite works on Node 20 as
// well as newer releases and needs no test-runner subprocesses.
import './engine.test.js';
import './solver.test.js';
import './content.test.js';
