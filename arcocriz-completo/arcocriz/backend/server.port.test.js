const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');

const { resolvePort } = require('./server');

test('resolvePort chooses a free port when the preferred port is busy', async () => {
  const port = 41000 + Math.floor(Math.random() * 1000);
  const blocker = net.createServer();

  await new Promise((resolve) => blocker.listen(port, resolve));

  try {
    const nextPort = await resolvePort(port, 2);
    assert.notStrictEqual(nextPort, port);
    assert.ok(nextPort >= port);
  } finally {
    await new Promise((resolve, reject) => blocker.close((err) => err ? reject(err) : resolve()));
  }
});
