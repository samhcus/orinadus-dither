import {createRoot} from 'react-dom/client';
import {OrinadusDither} from 'orinadus-dither';
import 'orinadus-dither/style.css';
import './style.css';
createRoot(document.getElementById('root')).render(<main><div className="stage"><OrinadusDither assetBase={`${import.meta.env.BASE_URL}brand`}/></div></main>);
