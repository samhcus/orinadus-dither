import {chromium} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';
import {checkCanvas,sampleCanvas} from './canvas-checks.mjs';
const root=resolve('demo-dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'};
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://local').pathname);if(!pathname.startsWith('/nested/')){res.writeHead(404).end();return;}const file=resolve(root,pathname.slice('/nested/'.length)||'index.html');if(!file.startsWith(root+sep)&&file!==resolve(root,'index.html')){res.writeHead(404).end();return;}if(!(await stat(file)).isFile())throw Error('Not file');res.writeHead(200,{'content-type':mime[extname(file)]??'application/octet-stream','cache-control':'no-store'});res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}/nested/`;
const browser=await chromium.launch();
try{
 for(const [width,reduced]of[[1280,false],[390,false],[390,true]]){
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600,reducedMotion:reduced?'reduce':'no-preference'});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin,{waitUntil:'domcontentloaded'});
  // Supply normal page space below the demo so real finger/document scrolling
  // can prove that the illustration never captures vertical navigation.
  await page.evaluate(()=>{document.querySelector('main').style.paddingBottom='1100px';});
  const result=await checkCanvas(page,{selector:'.stage [data-orinadus-dither]',pauseName:'Pause',resumeName:'Resume',mobile:width<600,reduced});
  await page.getByRole('button',{name:'Dark',exact:true}).click();const stage=page.locator('.stage [data-orinadus-dither]');await stage.scrollIntoViewIfNeeded();await page.waitForTimeout(100);assert.equal((await sampleCanvas(stage)).colors[0],'255,177,117','Ink responds to CSS theme changes');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'Demo has no overflow');assert.deepEqual(errors,[]);console.log('PASS demo',width,{reduced,...result});await context.close();
 }
 const consumer=await browser.newPage({viewport:{width:800,height:700}});await consumer.goto(new URL('consumer.html',origin).href);await consumer.waitForFunction(()=>document.querySelector('[data-orinadus-dither]')?.dataset.ready==='true');assert((await sampleCanvas(consumer.locator('[data-orinadus-dither]'))).count>100);await consumer.close();console.log('PASS built package consumer with exported CSS');
 const context=await browser.newContext({viewport:{width:600,height:700}});await context.route('**/orinadus-*-source.png',route=>route.fulfill({status:404,body:''}));const page=await context.newPage();await page.goto(origin);await page.waitForFunction(()=>document.querySelector('.stage [data-orinadus-dither]')?.dataset.ready==='fallback');const fallback=page.locator('.stage svg');assert(await fallback.isVisible());assert.equal(await fallback.locator('image').getAttribute('href'),'./brand/orinadus.png');await context.close();console.log('PASS independent static fallback');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
