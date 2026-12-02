#!/usr/bin/env node
// Every room-scoped Redis key must be cleaned up when its room is swept.
//
// roomSweeper.ts deletes a room's Redis keys from a hand-written list. That
// list has drifted twice: a game was added, its per-room config key was not
// listed, and the key outlived the room it belonged to. It is a leak rather
// than a fault -- the orphan waits out its own TTL, if it has one -- but it
// is the kind that only grows, and it is invisible in every test, because
// nothing behaves wrongly. You find it by reading the sweeper and comparing
// it to a grep, which nobody does.
//
// So it is checked here instead, the same way check-page-visibility.js
// catches the blank-page mistake that shipped three times.
//
// THE RULE: a template literal of the form `bahjah:<name>:${code}` anywhere
// in the server source names a room-scoped key, and `bahjah:<name>:` must
// appear in roomSweeper.ts's roomKeys list.
//
// Keys ending in something other than ${code} -- ${hostId}, ${userId} -- are
// not room-scoped and are deliberately ignored: see the comment above
// roomKeys for why sweeping a host-keyed key would be a bug rather than a
// tidy-up.

const fs = require('fs');
const path = require('path');

const SERVER_SRC = path.join(__dirname, '..', 'apps', 'server', 'src');
const SWEEPER = path.join(SERVER_SRC, 'modules', 'rooms', 'roomSweeper.ts');

// Room-keyed, but short-lived enough that a sweep would never see them.
// Listed by name so that adding one is a deliberate act.
const SELF_EXPIRING = new Set(['room-lock', 'tick-claim']);

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

const sweeperSrc = fs.readFileSync(SWEEPER, 'utf8');
// Only the roomKeys list counts: a name mentioned in a comment elsewhere in
// the file must not satisfy the check.
const listMatch = /const roomKeys = \(code: string\) => \[([\s\S]*?)\];/.exec(sweeperSrc);
if (!listMatch) {
  console.error('check-room-keys: could not find roomKeys in roomSweeper.ts.');
  console.error('If it was renamed or reshaped, update this script to match.');
  process.exit(1);
}
const listed = new Set(
  [...listMatch[1].matchAll(/bahjah:([a-z0-9-]+):/g)].map((m) => m[1])
);
// emptySinceKey() is in the list by function call rather than as a literal.
listed.add('room-empty');

const missing = new Map();
for (const file of walk(SERVER_SRC)) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/`bahjah:([a-z0-9-]+):\$\{code\}`/g)) {
    const name = m[1];
    if (listed.has(name) || SELF_EXPIRING.has(name)) continue;
    if (!missing.has(name)) missing.set(name, path.relative(path.join(__dirname, '..'), file));
  }
}

if (missing.size > 0) {
  console.error('These Redis keys are scoped to a room but are not cleaned up when it is swept.');
  console.error('They will outlive the rooms they belong to:\n');
  for (const [name, file] of missing) console.error(`  bahjah:${name}:\${code}   (${file})`);
  console.error('\nAdd each one to roomKeys in apps/server/src/modules/rooms/roomSweeper.ts.');
  console.error('If a key is genuinely not room-scoped, it should not be keyed by ${code}.\n');
  process.exit(1);
}

console.log(`All ${listed.size} room-scoped Redis keys are cleaned up by the room sweeper.`);
