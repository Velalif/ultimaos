@echo off
title UltimaOS (v4) - Local Server for Google Drive Mode
cd /d "%~dp0"
echo.
echo ==========================================================
echo   UltimaOS v4 - Local Server (http://localhost:8080)
echo ==========================================================
echo.
echo Keep this window open while using Google Drive mode!
echo Press Ctrl+C (or close this window) when you're done.
echo.

where python >nul 2>&1
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:8080"
  python -m http.server 8080 --bind 127.0.0.1
  goto :end
)

where node >nul 2>&1
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:8080"
  node -e "const http=require('http'),fs=require('fs'),path=require('path');const m={'.html':'text/html','.css':'text/css','.js':'application/javascript','.png':'image/png','.gif':'image/gif','.svg':'image/svg+xml','.txt':'text/plain','.json':'application/json'};http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u==='/')u='/index.html';const p=path.join(process.cwd(),u);if(!p.startsWith(process.cwd())){r.writeHead(403);return r.end('Forbidden');}fs.readFile(p,(e,d)=>{if(e){r.writeHead(404);return r.end('Not found');}r.writeHead(200,{'Content-Type':m[path.extname(p)]||'application/octet-stream'});r.end(d);});}).listen(8080,'127.0.0.1',()=>console.log('Serving on http://localhost:8080'));"
  goto :end
)

echo Could not find Python or Node.js to start the local server.
echo Opening index.html directly (Local Browser Mode only).
start "" "%~dp0index.html"
pause

:end

