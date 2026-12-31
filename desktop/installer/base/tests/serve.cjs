// A small file server with ranges, so the updater can fetch only the parts that changed.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const [dir, port] = process.argv.slice(2);
http.createServer((q, r) => {
  const f = path.join(dir, path.basename(decodeURIComponent(q.url.split('?')[0])));
  if (!fs.existsSync(f)) { console.log('404', q.url); r.writeHead(404); return r.end(); }
  const size = fs.statSync(f).size, m = /^bytes=(.+)$/.exec(q.headers.range || '');
  if (!m) { console.log('200', path.basename(f), size); r.writeHead(200, { 'content-length': size }); return fs.createReadStream(f).pipe(r); }
  const parts = m[1].split(',').map(p => { const [a, b] = p.trim().split('-').map(Number); return [a, Math.min(b || size - 1, size - 1)]; });
  const sent = parts.reduce((n, [a, b]) => n + b - a + 1, 0); console.log('206', path.basename(f), sent, 'bytes in', parts.length, 'parts');
  const h = fs.openSync(f, 'r'), read = (a, b) => { const o = Buffer.alloc(b - a + 1); fs.readSync(h, o, 0, o.length, a); return o; };
  if (parts.length === 1) { const [a, b] = parts[0]; r.writeHead(206, { 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); r.end(read(a, b)); }
  else { r.writeHead(206, { 'content-type': 'multipart/byteranges; boundary=cut' }); for (const [a, b] of parts) { r.write(`\r\n--cut\r\nContent-Type: application/octet-stream\r\nContent-Range: bytes ${a}-${b}/${size}\r\n\r\n`); r.write(read(a, b)); } r.end('\r\n--cut--\r\n'); }
  fs.closeSync(h);
}).listen(Number(port), '127.0.0.1', () => console.log('ready'));
