//localhost:3000
//localhost:3000/user
//localhost:300/feed

const http = require('http');
const url = require('url');

http.createServer(
 (req,resp)=>{
   const path = url.parse(req.url, true).pathname;
   resp.setHeader('Content-Type','text/html; charset=utf-8');

   if(path === '/user'){
       resp.end("[user] name : yoomi, message : justdoit");
   } else if(path === '/feed') {
      resp.end(
        ` <ul>
           <li> 아메리카노</li>
           <li> 바닐라 라떼</li>
           <li> 카푸치노</li>
           </ul>
        `
      );
   } else {
       resp.statusCode = 404;
       resp.end('404 page not found!');
   }
 }


).listen('3000',()=> console.log('router server ok!'));