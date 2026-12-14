// A real MQTT broker for the tests, reachable over WebSocket like HiveMQ Cloud.
// Username "tester", password "secret".
import { createServer } from 'node:http';
import { WebSocketServer, createWebSocketStream } from 'ws';
import aedesPkg from 'aedes';

const port = Number(process.env.BROKER_PORT || 4174);
const broker = await aedesPkg.createBroker();
broker.authenticate = (client, username, password, done) => {
  if (username === 'tester' && String(password || '') === 'secret') return done(null, true);
  const err = new Error('bad login'); err.returnCode = 4; done(err, false);
};
const http = createServer((req, res) => res.writeHead(200).end('broker'));
const wss = new WebSocketServer({ server: http, path: '/mqtt', handleProtocols: protocols => (protocols.has('mqtt') ? 'mqtt' : false) });
wss.on('connection', ws => broker.handle(createWebSocketStream(ws)));
http.listen(port, () => console.log(`MQTT broker on ws://localhost:${port}/mqtt`));
