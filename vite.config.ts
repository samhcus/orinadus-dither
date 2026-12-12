import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({base:'./',plugins:[react()],build:{outDir:'demo-dist',rolldownOptions:{input:{demo:resolve(import.meta.dirname,'index.html'),consumer:resolve(import.meta.dirname,'consumer.html')}}},preview:{host:'127.0.0.1',port:39047,strictPort:true}});
