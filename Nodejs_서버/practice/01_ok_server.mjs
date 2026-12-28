import http from 'node:http';

const PORT = process.env.PORT ?? 3000;

const server = http.createServer((req, res) => {
    console.log('요청 : ' + req.method + ' ' + req.url);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('OK');
});

server.listen(PORT, () => console.log('OK 서버 시작 : http://localhost:' + PORT));