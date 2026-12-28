const http = require("http");
let count = 0;

const server = http.createServer(
  (req,res)=>{
    log(count);
    res.statusCode = 200;
    res.setHeader("Content-Type","text/plain");
    res.end('Ok!');
    }
);

function log() {
  console.log(count +=1);
}

server.listen(8001, ()=>{console.log("Hello Node.js Server! start ....")});