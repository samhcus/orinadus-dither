import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [pack]=JSON.parse(execFileSync('npm',['pack','--dry-run','--json'],{encoding:'utf8'}));
const names=new Set(pack.files.map(file=>file.path));
for(const name of ['dist/orinadus-dither.js','dist/style.css','dist/index.d.ts','public/brand/orinadus-left-source.png','public/brand/orinadus-right-source.png','public/brand/orinadus.png','LICENSE','NOTICE.md'])assert(names.has(name),`Package missing ${name}`);
for(const name of names)assert(!/(?:^|\/)(?:node_modules|\.env[^/]*|\.git)(?:\/|$)|lion|attachments/.test(name),`Unexpected package file ${name}`);
const source=await readFile('dist/orinadus-dither.js','utf8');assert(source.trimStart().startsWith('"use client";'),'Client boundary preserved');assert(!source.includes('next/image')&&!source.includes('@/'),'No private-site imports');
console.log(`Package ready: ${names.size} files, ${pack.size} bytes`);
