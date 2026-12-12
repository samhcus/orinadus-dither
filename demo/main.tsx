import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrinadusDither } from "../src/index";
import "./style.css";
const assetBase=`${import.meta.env.BASE_URL}brand`;
function Demo(){
 const [paused,setPaused]=useState(false),[dark,setDark]=useState(false),[ink,setInk]=useState("#b44816");
 useEffect(()=>{document.documentElement.style.setProperty("--orinadus-ink",ink);},[ink]);
 useEffect(()=>{document.documentElement.classList.toggle("dark",dark);},[dark]);
 return <main><header><h1>Orinadus</h1><a href="https://github.com/samhcus/orinadus-dither">Source</a></header>
 <div className="stage"><OrinadusDither paused={paused} assetBase={assetBase}/></div>
 <div className="controls"><button onClick={()=>setPaused(!paused)} aria-pressed={paused}>{paused?"Resume":"Pause"}</button><button onClick={()=>{setDark(!dark);setInk(dark?"#b44816":"#ffb175");}}>{dark?"Light":"Dark"}</button><label>Ink<input type="color" aria-label="Ink color" value={ink} onChange={e=>setInk(e.target.value)}/></label></div>
 <p>Move the pointer, or use arrow keys, Enter and Space.</p>
 <div className="compact" aria-label="Compact preview"><OrinadusDither compact paused={paused} assetBase={assetBase}/></div>
 </main>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Demo/></StrictMode>);
