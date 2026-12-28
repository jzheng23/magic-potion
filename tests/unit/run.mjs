// Runs every unit test file in one process, so the suite works on Node 20 as
// well as newer releases and needs no test-runner subprocesses.
import './engine.test.js';
import './solver.test.js';
import './legend.test.js';
import './helpers.test.js';
import './save.test.js';
import './reminder.test.js';
import './content.test.js';
