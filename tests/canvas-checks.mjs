import assert from 'node:assert/strict';

export async function sampleCanvas(stage) {
  return stage.locator('canvas').evaluate(canvas => {
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let hash=2166136261,count=0,fractional=0,left=canvas.width,top=canvas.height,right=-1,bottom=-1;
    const colors=new Set();
    for(let i=0;i<data.length;i+=4){
      hash=Math.imul(hash^data[i],16777619);hash=Math.imul(hash^data[i+3],16777619);
      if(data[i+3]!==0&&data[i+3]!==255)fractional++;
      if(data[i+3]){const n=i/4,x=n%canvas.width,y=Math.floor(n/canvas.width);count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);colors.add(`${data[i]},${data[i+1]},${data[i+2]}`);}
    }
    const rect=canvas.getBoundingClientRect();
    return {hash:hash>>>0,count,fractional,colors:[...colors],width:canvas.width,height:canvas.height,bbox:{left,right,top,bottom},cssWidth:rect.width,cssHeight:rect.height};
  });
}

export async function checkCanvas(page,{selector,pauseName,resumeName,reduced=false,mobile=false}) {
  const stage=page.locator(selector);
  await stage.scrollIntoViewIfNeeded();
  await page.waitForFunction(sel=>document.querySelector(sel)?.dataset.ready==='true',selector,{timeout:20000});
  await page.waitForTimeout(100);
  const first=await sampleCanvas(stage);
  assert(first.count>50,'Real logo pixels are painted');
  assert.equal(first.fractional,0,'Dither alpha is binary');assert.equal(first.colors.length,1,'Only one ink color');
  assert(first.width*first.height<=40000,'Raster budget bounded');
  assert(Math.abs(first.cssWidth/first.width-first.cssHeight/first.height)<.06,'Both raster axes use one pixel scale');
  const ratio=(first.bbox.right-first.bbox.left+1)/(first.bbox.bottom-first.bbox.top+1);
  assert(ratio>.87&&ratio<1.15,'Original paired source proportions retained');
  await page.waitForTimeout(240);const second=await sampleCanvas(stage);
  if(reduced)assert.equal(first.hash,second.hash,'Reduced-motion idle is static');
  else assert.notEqual(first.hash,second.hash,'Ambient motion changes actual painted pixels');
  await stage.focus();await page.keyboard.press('Enter');await page.waitForTimeout(160);
  assert.notEqual((await sampleCanvas(stage)).hash,second.hash,'Keyboard input paints a response');
  if(reduced){await page.waitForTimeout(850);const settled=await sampleCanvas(stage);await page.waitForTimeout(240);assert.equal((await sampleCanvas(stage)).hash,settled.hash,'Explicit reduced-motion response ends');}
  else {
    await page.keyboard.press('Escape');await page.waitForTimeout(200);const base=await sampleCanvas(stage);const box=await stage.boundingBox();
    await page.mouse.move(box.x+(base.bbox.right+1)/base.width*box.width+18,box.y+(base.bbox.top+base.bbox.bottom)/2/base.height*box.height);
    await page.waitForTimeout(220);const pulled=await sampleCanvas(stage);
    assert(pulled.bbox.right>base.bbox.right+1,'Pointer physically pulls the nearest outer contour');
    await page.mouse.move(1,1);
  }
  await page.getByRole('button',{name:pauseName,exact:true}).click();await page.waitForTimeout(120);
  const paused=await sampleCanvas(stage);await page.waitForTimeout(260);assert.equal((await sampleCanvas(stage)).hash,paused.hash,'Pause stops painted frames');
  await page.getByRole('button',{name:resumeName,exact:true}).click();await page.waitForTimeout(220);
  if(!reduced)assert.notEqual((await sampleCanvas(stage)).hash,paused.hash,'Resume paints again');
  if(mobile){
    await stage.scrollIntoViewIfNeeded();const box=await stage.boundingBox();const cdp=await page.context().newCDPSession(page);
    const x=box.x+box.width/2,y=Math.min(box.y+box.height*.6,760);const before=await page.evaluate(()=>scrollY);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    for(let i=1;i<=6;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-i*20,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(300);
    assert(await page.evaluate(()=>scrollY)>before+30,'Native finger scroll works over the illustration');
  }
  await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(100);
  const isOffscreen=()=>stage.evaluate(el=>{const r=el.getBoundingClientRect();return r.bottom<=0||r.top>=innerHeight;});
  if(!await isOffscreen()){await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(100);}
  if(!await isOffscreen()){
    // A short host page may keep part of the logo visible at both scroll ends.
    // Supply realistic page space, then test the actual intersection boundary.
    await page.evaluate(()=>{const spacer=document.createElement('div');spacer.style.height='1100px';spacer.setAttribute('aria-hidden','true');document.body.append(spacer);scrollTo(0,document.documentElement.scrollHeight);});
    await page.waitForTimeout(100);
  }
  assert(await isOffscreen(),'Real page scroll places illustration fully offscreen');
  const frozen=await sampleCanvas(stage);await page.waitForTimeout(260);assert.equal((await sampleCanvas(stage)).hash,frozen.hash,'Offscreen pixels stop changing');
  return {pixels:first.count,raster:[first.width,first.height],color:first.colors[0]};
}
