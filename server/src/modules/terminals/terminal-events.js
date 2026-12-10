const { EventEmitter } = require('node:events');
const events = new EventEmitter();
events.setMaxListeners(0);
function notifyTerminalChange() { events.emit('changed'); }
function terminalMutationEvents(req,res,next) {
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && (/^\/api\/admin\/(terminals|routes|fares|operators|obstructions|transportation-types|vehicles|assignments|users|drivers)(\/|$)/.test(req.path) || req.path === '/api/driver/availability' || /^\/api\/(operations|admin\/operations)(\/|$)/.test(req.path)) && !['/api/admin/fares/preview','/api/admin/routes/road-preview'].includes(req.path)) {
    res.once('finish',() => { if (res.statusCode < 400) notifyTerminalChange(); });
  }
  next();
}
function subscribe(req,res) {
  res.set({ 'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no' });
  res.flushHeaders();
  res.write('event: ready\ndata: {}\n\n');
  const changed = () => res.write('event: terminals\ndata: {}\n\n');
  events.on('changed',changed);
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'),30000);
  heartbeat.unref();
  req.once('close',() => { clearInterval(heartbeat);events.off('changed',changed); });
}
module.exports = { terminalMutationEvents,subscribe,notifyTerminalChange };
